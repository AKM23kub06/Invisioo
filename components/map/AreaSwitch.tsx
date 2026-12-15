import { Layers } from "lucide-react";
import { COMPARED, type AreaMode } from "@/components/map/AreaLayer";
import { ASPECTS, CITY, type Aspect } from "@/lib/registry";

const MODES: [AreaMode, string][] = [
  ["off", "Выключить"],
  ["districts", "Районы"],
  ["zones", "Зоны"],
];

const MEANING: Record<AreaMode, string> = {
  off: "Покажет, как с доступностью в разных частях города.",
  districts:
    "По реестру Smart Almaty: 14 273 проверенных объекта, оценки для людей с нарушением опорно-двигательного аппарата. Район сравниваем со средним по городу. Это ориентир: когда город проверял одно место дважды, оценки часто расходились.",
  zones:
    "Нейросеть PINN считает доступность вокруг проверенных мест. Без цвета — там ещё нет данных.",
};

export default function AreaSwitch({
  mode,
  onChange,
  aspect,
  onAspect,
}: {
  mode: AreaMode;
  onChange: (m: AreaMode) => void;
  aspect: Aspect;
  onAspect: (a: Aspect) => void;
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
      {mode === "districts" && (
        <>
          <div role="group" aria-label="Что сравнивать" className="mt-1.5 flex flex-wrap gap-1">
            {ASPECTS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={aspect === id}
                onClick={() => onAspect(id)}
                className={`rounded-full border px-2 py-1 text-[11px] ${
                  aspect === id
                    ? "border-gray-900 bg-gray-900 text-white"
                    : "border-gray-300 bg-white text-gray-800 hover:bg-gray-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-gray-700">
            {([1, 0, -1] as const).map((c) => (
              <span key={c} className="inline-flex items-center gap-1">
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full"
                  style={{ background: COMPARED[c].color }}
                />
                {COMPARED[c].label}
              </span>
            ))}
            <span>По городу: {Math.round(CITY[aspect] * 100)}%</span>
          </p>
        </>
      )}
      {mode === "zones" && (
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
