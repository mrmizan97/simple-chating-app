"use client";
// Audio message bubble — player + collapsible transcript.
//
// The transcript can arrive after the message is rendered (Whisper runs
// out-of-band on the server). The parent updates the `transcript` prop
// when the `transcript_ready` socket event lands, so this component just
// re-renders from props.

import { useState } from "react";

export default function AudioMessage({ apiUrl, attachmentPath, transcript, isOwn }) {
  const [showTranscript, setShowTranscript] = useState(false);
  const src = attachmentPath?.startsWith("http")
    ? attachmentPath
    : `${apiUrl}${attachmentPath}`;

  const accent = isOwn ? "text-white/90" : "text-gray-600";

  return (
    <div className="flex flex-col gap-1.5">
      <audio src={src} controls className="max-w-full" data-testid="audio-player" />
      {transcript ? (
        <button
          type="button"
          onClick={() => setShowTranscript((v) => !v)}
          className={`text-[11px] underline self-start ${accent}`}
          data-testid="audio-transcript-toggle"
        >
          {showTranscript ? "Hide transcript" : "Show transcript"}
        </button>
      ) : (
        <span className={`text-[11px] italic ${accent}`}>Transcribing…</span>
      )}
      {showTranscript && transcript && (
        <p className="text-xs whitespace-pre-wrap" data-testid="audio-transcript-text">
          {transcript}
        </p>
      )}
    </div>
  );
}
