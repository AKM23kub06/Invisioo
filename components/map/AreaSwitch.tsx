import { Layers } from "lucide-react";
import type { AreaMode } from "@/components/map/AreaLayer";

const MODES: [AreaMode, string][] = [
  ["off", "Выключить"],
  ["districts", "Районы"],
  ["zones", "Зоны"],
];

const MEANING: Record<AreaMode, string> = {
  off: "Покажет, где в городе больше доступных мест.",
  districts:
    "Чем зеленее район, тем больше в нём доступных мест. Серый — проверено меньше трёх мест.",
  zones:
    "Нейросеть PINN считает доступность вокруг проверенных мест. Без цвета — там ещё нет данных.",
};

export default function AreaSwitch({
  mode,
  onChange,
}: {
  mode: AreaMode;
  onChange: (m: AreaMode) => void;
}) {
  return (
    <div>
      <p className="mb-1 flex items-center gap-1 text-[12px] text-gray-700">
        <Layers className="h-3.5 w-3.5" aria-hidden /> Раскрасить карту:
      </p>
      <div role="group" aria-label="Раскрасить карту" className="flex gap-1.5">
        {MODES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => onChange(id)}
            className={`flex-1 rounded-xl border px-2 py-1.5 text-[11px] font-semibold ${
              mode === id
                ? "border-[#0f5fb5] bg-[#0f5fb5] text-white"
                : "border-gray-300 bg-white text-gray-800 hover:bg-gray-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-gray-700">{MEANING[mode]}</p>
      {mode !== "off" && (
        <div className="mt-1 flex items-center gap-2 text-[10px] text-gray-700">
          недоступно
          <span
            aria-hidden
            className="h-2 flex-1 rounded-full"
            style={{ background: "linear-gradient(90deg,#dc2626,#f59e0b,#16a34a)" }}
          />
          доступно
        </div>
      )}
    </div>
  );
}
