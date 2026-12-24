"use client";

import { useState } from "react";
import Link from "next/link";
import { Mic, Square, Loader2, Volume2, Trash2, Maximize2, X } from "lucide-react";
import { ENGINES, useWhisper, speak, type Engine } from "@/components/speech/useWhisper";

type Line = { who: "them" | "me"; text: string };

const QUICK = [
  "Здравствуйте! Я не слышу, пишите мне или говорите в телефон.",
  "Остановите, пожалуйста, здесь.",
  "Повторите, пожалуйста, ещё раз.",
  "Спасибо!",
];

export default function TalkPage() {
  const [engine, setEngine] = useState<Engine>("whisper");
  const { state, progress, error, start, stop } = useWhisper("russian", engine);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState("");
  const [big, setBig] = useState<string | null>(null);

  const say = (t: string) => {
    const text = t.trim();
    if (!text) return;
    setLines((l) => [...l, { who: "me", text }]);
    speak(text);
    setBig(text);
    setDraft("");
  };

  const listening = state === "recording";
  const thinking = state === "thinking";

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 py-6">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Разговор</h1>
        <Link href="/" className="text-sm text-[#177ee1]">← На карту</Link>
      </div>
      <p className="mb-4 text-sm text-gray-600">
        Для тех, кто не слышит. Собеседник говорит в телефон — его слова появляются на экране.
        Вы печатаете ответ — он показывается крупно и читается вслух. Речь распознаёт Whisper прямо
        в браузере или Vosk со словарём INvisioo на нашем сервере — запись нигде не сохраняется.
      </p>
      <label className="mb-3 flex items-center gap-2 text-sm text-gray-700">
        Модель речи:
        <select
          value={engine}
          onChange={(e) => setEngine(e.target.value as Engine)}
          disabled={listening || thinking}
          className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-sm"
        >
          {(Object.keys(ENGINES) as Engine[]).map((k) => (
            <option key={k} value={k}>{ENGINES[k]}</option>
          ))}
        </select>
      </label>

      <div className="flex-1 space-y-3 overflow-y-auto rounded-xl border bg-gray-50 p-3" aria-live="polite">
        {lines.length === 0 && (
          <p className="text-center text-sm text-gray-500">Нажмите большую кнопку и дайте собеседнику сказать.</p>
        )}
        {lines.map((l, i) => (
          <div key={i} className={l.who === "them" ? "text-left" : "text-right"}>
            <div
              className={`inline-block max-w-[85%] rounded-2xl px-4 py-2 ${
                l.who === "them" ? "bg-white text-2xl font-semibold text-gray-900 shadow" : "bg-[#177ee1] text-lg text-white"
              }`}
            >
              {l.text}
            </div>
          </div>
        ))}
        {thinking && (
          <p className="flex items-center gap-2 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            {engine === "whisper" && progress && progress < 100 ? `Загружаю модель ${progress}% (один раз)` : "Распознаю…"}
          </p>
        )}
      </div>

      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}

      <button
        type="button"
        disabled={thinking}
        onClick={async () => {
          if (listening) {
            const t = await stop();
            if (t) setLines((l) => [...l, { who: "them", text: t }]);
          } else start();
        }}
        className={`mt-4 flex w-full items-center justify-center gap-3 rounded-2xl py-5 text-xl font-bold text-white ${
          listening ? "bg-red-600" : "bg-[#177ee1]"
        } disabled:opacity-60`}
      >
        {listening ? <Square className="h-7 w-7" /> : <Mic className="h-7 w-7" />}
        {listening ? "Готово — показать текст" : "Слушать собеседника"}
      </button>

      <div className="mt-4 flex flex-wrap gap-2">
        {QUICK.map((q) => (
          <button key={q} type="button" onClick={() => say(q)} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm hover:bg-gray-200">
            {q}
          </button>
        ))}
      </div>

      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          say(draft);
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Напишите ответ…"
          className="flex-1 rounded-xl border px-3 py-3 text-lg"
        />
        <button type="submit" className="flex items-center gap-1 rounded-xl bg-gray-900 px-4 text-white" aria-label="Показать и озвучить">
          <Volume2 className="h-5 w-5" />
        </button>
        <button type="button" onClick={() => setBig(draft || lines.filter((l) => l.who === "me").at(-1)?.text || null)} className="rounded-xl bg-gray-100 px-3" aria-label="Показать крупно">
          <Maximize2 className="h-5 w-5" />
        </button>
        <button type="button" onClick={() => setLines([])} className="rounded-xl bg-gray-100 px-3" aria-label="Очистить">
          <Trash2 className="h-5 w-5" />
        </button>
      </form>

      {big && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white p-6" onClick={() => setBig(null)}>
          <button type="button" className="absolute right-4 top-4 rounded-full bg-gray-100 p-2" aria-label="Закрыть">
            <X className="h-6 w-6" />
          </button>
          <p className="text-center text-5xl font-bold leading-tight text-gray-900 sm:text-6xl">{big}</p>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              speak(big);
            }}
            className="mt-8 flex items-center gap-2 rounded-xl bg-[#177ee1] px-5 py-3 text-lg text-white"
          >
            <Volume2 className="h-5 w-5" /> Повторить вслух
          </button>
        </div>
      )}
    </main>
  );
}
