"use client";

import { Mic, Square, Loader2 } from "lucide-react";
import { useWhisper } from "./useWhisper";

export default function MicButton({ onText }: { onText: (t: string) => void }) {
  const { state, progress, error, start, stop } = useWhisper();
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
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}
