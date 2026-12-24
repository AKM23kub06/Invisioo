"use client";

import { Mic, Square, Loader2 } from "lucide-react";
import { useState } from "react";
import { ENGINES, useWhisper, type Engine } from "./useWhisper";

export default function MicButton({ onText }: { onText: (t: string) => void }) {
  const [engine, setEngine] = useState<Engine>("whisper");
  const { state, progress, error, start, stop } = useWhisper("russian", engine);
  const busy = state === "thinking";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          if (state === "recording") {
            const t = await stop();
            if (t) onText(t);
          } else start();
        }}
        className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium ${
          state === "recording" ? "bg-red-600 text-white" : "bg-gray-100 text-gray-800 hover:bg-gray-200"
        } disabled:opacity-60`}
        aria-label={state === "recording" ? "Остановить запись" : "Надиктовать отзыв"}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : state === "recording" ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        {state === "recording" ? "Стоп" : busy ? (progress && progress < 100 ? `Загрузка ${progress}%` : "Распознаю…") : "Надиктовать"}
      </button>
      <select
        value={engine}
        onChange={(e) => setEngine(e.target.value as Engine)}
        disabled={state === "recording" || busy}
        aria-label="Модель распознавания речи"
        className="rounded-lg border border-gray-200 bg-white px-2 py-1 text-xs text-gray-800"
      >
        {(Object.keys(ENGINES) as Engine[]).map((k) => (
          <option key={k} value={k}>
            {ENGINES[k]}
          </option>
        ))}
      </select>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}
