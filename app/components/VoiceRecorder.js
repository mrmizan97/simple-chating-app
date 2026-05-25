"use client";
// Voice message recorder.
//
// Why a separate component: keeps the MediaRecorder lifecycle + permission
// prompts isolated. page.js stays focused on chat state, this file owns the
// audio capture. Records WebM/Opus (the default in Chromium/Firefox) and
// uploads via multipart to /messages/audio. The server handles transcription
// out-of-band and emits `transcript_ready` once Whisper finishes.

import { useEffect, useRef, useState } from "react";

export default function VoiceRecorder({ apiUrl, token, active, onSent, disabled }) {
  const [state, setState] = useState("idle"); // idle | recording | preview | uploading
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [error, setError] = useState(null);

  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const tickRef = useRef(null);

  // Free the object URL when a new preview replaces it or on unmount.
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  // Make sure we never leak the mic stream when the component unmounts mid-record.
  useEffect(() => () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      try { recorderRef.current.stop(); } catch {}
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (tickRef.current) clearInterval(tickRef.current);
  }, []);

  const start = async () => {
    if (disabled || state !== "idle") return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      // Use whatever MediaRecorder MIME the browser supports; server accepts
      // webm/ogg/mp4/wav.
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        setBlob(audioBlob);
        const url = URL.createObjectURL(audioBlob);
        setPreviewUrl(url);
        setState("preview");
        streamRef.current?.getTracks().forEach((t) => t.stop());
      };
      recorder.start();
      setState("recording");
      setSeconds(0);
      tickRef.current = setInterval(() => setSeconds((s) => s + 1), 1000);
    } catch (err) {
      setError(err.name === "NotAllowedError"
        ? "Microphone permission denied"
        : err.message || "Could not access microphone");
    }
  };

  const stop = () => {
    if (state !== "recording") return;
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
    try { recorderRef.current?.stop(); } catch {}
  };

  const reset = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setBlob(null);
    setPreviewUrl(null);
    setSeconds(0);
    setState("idle");
    setError(null);
  };

  const send = async () => {
    if (!blob || !active || !token) return;
    setState("uploading");
    try {
      const form = new FormData();
      form.append("audio", blob, "voice.webm");
      if (active.kind === "group") form.append("groupId", String(active.id));
      else form.append("receiverId", String(active.id));

      const res = await fetch(`${apiUrl}/api/auth/messages/audio`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok || !data.status) throw new Error(data.message || "Upload failed");
      onSent?.(data.message);
      reset();
    } catch (err) {
      setError(err.message);
      setState("preview");
    }
  };

  const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  if (state === "idle") {
    return (
      <button
        type="button"
        onClick={start}
        disabled={disabled}
        title="Record voice message"
        className="p-2.5 md:p-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full transition disabled:opacity-50"
        data-testid="voice-record-start"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M12 18.75a6 6 0 006-6v-1.5a6 6 0 10-12 0v1.5a6 6 0 006 6zm0 0v3m-3 0h6" />
        </svg>
      </button>
    );
  }

  if (state === "recording") {
    return (
      <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-full px-3 py-2">
        <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
        <span className="text-sm text-red-700 font-mono" data-testid="voice-record-timer">{fmt(seconds)}</span>
        <button onClick={stop} className="text-sm text-red-700 font-semibold underline" data-testid="voice-record-stop">
          Stop
        </button>
      </div>
    );
  }

  // preview / uploading
  return (
    <div className="flex items-center gap-2 bg-gray-50 border border-gray-200 rounded-full px-3 py-2">
      {previewUrl && <audio src={previewUrl} controls className="h-8" />}
      <button
        onClick={reset}
        disabled={state === "uploading"}
        className="text-xs text-gray-600 underline"
        data-testid="voice-record-cancel"
      >
        Discard
      </button>
      <button
        onClick={send}
        disabled={state === "uploading"}
        className="text-xs bg-blue-600 text-white px-3 py-1 rounded-full font-semibold disabled:opacity-50"
        data-testid="voice-record-send"
      >
        {state === "uploading" ? "Sending…" : "Send"}
      </button>
      {error && <span className="text-xs text-red-600 ml-2">{error}</span>}
    </div>
  );
}
