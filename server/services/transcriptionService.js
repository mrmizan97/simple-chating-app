// Voice-to-text via Groq Whisper.
//
// Why Groq Whisper over OpenAI's: it's the same model (whisper-large-v3)
// served on Groq's faster inference — same accuracy, lower latency, cheaper
// per minute. Drop-in compatible API shape.
//
// Failure handling: transcription is best-effort. If the key is missing or
// the call fails, the audio message still posts; we just don't fill in
// `transcript`. Never let a transcription error block message delivery.

import fs from 'fs';

const GROQ_TRANSCRIBE_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MODEL = 'whisper-large-v3-turbo';

class TranscriptionService {
  isEnabled() {
    return Boolean(process.env.GROQ_API_KEY);
  }

  // Returns { text } on success, or null if disabled / errored.
  async transcribeFile(absolutePath, mimeType) {
    if (!this.isEnabled()) return null;
    if (!fs.existsSync(absolutePath)) {
      console.warn('[transcription] file missing:', absolutePath);
      return null;
    }
    try {
      const form = new FormData();
      const buf = await fs.promises.readFile(absolutePath);
      const filename = absolutePath.split(/[/\\]/).pop() ?? 'audio.webm';
      form.append('file', new Blob([buf], { type: mimeType || 'audio/webm' }), filename);
      form.append('model', MODEL);
      form.append('response_format', 'json');
      // Tell Whisper the language is unknown — let it auto-detect.
      // `temperature: 0` keeps the transcript stable for the same input.
      form.append('temperature', '0');

      const res = await fetch(GROQ_TRANSCRIBE_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        body: form,
      });

      if (!res.ok) {
        const body = await res.text();
        console.warn('[transcription] Groq error', res.status, body.slice(0, 200));
        return null;
      }
      const data = await res.json();
      const text = (data?.text || '').trim();
      return text ? { text } : null;
    } catch (err) {
      console.warn('[transcription] failed:', err.message);
      return null;
    }
  }
}

export default new TranscriptionService();
