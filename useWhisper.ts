"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type WhisperState = "idle" | "loading" | "recording" | "thinking" | "error";

async function toMono16k(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const ctx = new AudioContext({ sampleRate: 16000 });
  const decoded = await ctx.decodeAudioData(buf);
  await ctx.close();
  if (decoded.numberOfChannels === 1) return decoded.getChannelData(0);
  const a = decoded.getChannelData(0);
  const b = decoded.getChannelData(1);
  const mono = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) mono[i] = (a[i] + b[i]) / 2;
  return mono;
}

// Whisper base работает прямо в браузере. Vosk small-ru со словарём INvisioo — на нашем сервере
// (запись не сохраняется).
export type Engine = "whisper" | "vosk";
export const ENGINES: Record<Engine, string> = {
  whisper: "Whisper base (в браузере)",
  vosk: "Vosk small-ru + наш словарь",
};

async function vosk(audio: Float32Array): Promise<string> {
  const pcm = Int16Array.from(audio, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767))));
  const res = await fetch("/api/asr/vosk", { method: "POST", body: pcm.buffer, headers: { "Content-Type": "application/octet-stream" } });
  if (!res.ok) throw new Error(String(res.status));
  return ((await res.json()).text as string) ?? "";
}

export function useWhisper(language = "russian", engine: Engine = "whisper") {
  const worker = useRef<Worker | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const waiters = useRef(new Map<number, (t: string) => void>());
  const nextId = useRef(1);
  const [state, setState] = useState<WhisperState>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");

  const getWorker = useCallback(() => {
    if (worker.current) return worker.current;
    const w = new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
    const files = new Map<string, [number, number]>();
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "progress") {
        files.set(m.file, [m.loaded, m.total]);
        let l = 0, t = 0;
        files.forEach(([a, b]) => { l += a; t += b; });
        setProgress(t ? Math.round((l / t) * 100) : 0);
      } else if (m.type === "result") {
        waiters.current.get(m.id)?.(m.text);
        waiters.current.delete(m.id);
      } else if (m.type === "error") {
        setError("Не получилось распознать речь. Попробуйте ещё раз.");
        setState("error");
        waiters.current.get(m.id)?.("");
        waiters.current.delete(m.id);
      }
    };
    worker.current = w;
    return w;
  }, []);

  useEffect(() => () => { worker.current?.terminate(); recorder.current?.stream.getTracks().forEach((t) => t.stop()); }, []);

  const start = useCallback(async () => {
    setError("");
    try {
      if (engine === "whisper") getWorker().postMessage({ id: 0 });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.start();
      recorder.current = rec;
      setState("recording");
    } catch {
      setError("Нет доступа к микрофону. Разрешите его в настройках браузера.");
      setState("error");
    }
  }, [getWorker, engine]);

  const stop = useCallback(async (): Promise<string> => {
    const rec = recorder.current;
    if (!rec) return "";
    const done = new Promise<void>((r) => (rec.onstop = () => r()));
    rec.stop();
    await done;
    rec.stream.getTracks().forEach((t) => t.stop());
    recorder.current = null;
    setState("thinking");
    const audio = await toMono16k(new Blob(chunks.current, { type: rec.mimeType }));
    if (audio.length < 16000 * 0.4) { setState("idle"); return ""; }
    if (engine === "vosk") {
      try {
        const text = await vosk(audio);
        setState("idle");
        return text;
      } catch {
        setError("Vosk не ответил. Попробуйте ещё раз или выберите Whisper.");
        setState("error");
        return "";
      }
    }
    const id = nextId.current++;
    const text = await new Promise<string>((resolve) => {
      waiters.current.set(id, resolve);
      getWorker().postMessage({ id, audio, language }, [audio.buffer]);
    });
    setState((s) => (s === "error" ? s : "idle"));
    return text;
  }, [getWorker, language, engine]);

  return { state, progress, error, start, stop };
}

export function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "ru-RU";
  const ru = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("ru"));
  if (ru) u.voice = ru;
  window.speechSynthesis.speak(u);
}
