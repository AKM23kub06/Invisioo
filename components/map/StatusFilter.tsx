import { STATUS, STATUS_IDS, type PlaceStatus } from "@/lib/placeStatus";

export type StatusChoice = PlaceStatus | "all";

const ALL_MEANING =
  "Цвет точки показывает, можно ли попасть внутрь на коляске. Он меняется сам, когда проверка подтвердит отзыв.";

// Цветные кнопки: что значит цвет, сколько таких мест, показать только их
export default function StatusFilter({
  active,
  counts,
  onChange,
}: {
  active: StatusChoice;
  counts: Record<PlaceStatus, number>;
  onChange: (s: StatusChoice) => void;
}) {
  const total = STATUS_IDS.reduce((s, id) => s + counts[id], 0);
  const button = (id: StatusChoice, label: string, count: number, color: string) => {
    const on = active === id;
    return (
      <button
        key={id}
        type="button"
        aria-pressed={on}
        onClick={() => onChange(id)}
        style={on ? { background: color, borderColor: color } : undefined}
        className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[11px] font-medium ${
          on ? "text-white" : "border-gray-300 bg-white text-gray-800 hover:bg-gray-100"
        }`}
      >
        {id !== "all" && (
          <span
            aria-hidden
            style={{ background: STATUS[id].color }}
            className={`h-2.5 w-2.5 rounded-full ${on ? "ring-2 ring-white" : ""}`}
          />
        )}
        {label} <span className={on ? "" : "text-gray-600"}>{count}</span>
      </button>
    );
  };

  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {button("all", "Все", total, "#1f2937")}
        {STATUS_IDS.map((id) =>
          // жёлтый темнее, чтобы белый текст читался
          button(id, STATUS[id].short, counts[id], id === "partial" ? "#b45309" : STATUS[id].color)
        )}
      </div>
      <p aria-live="polite" className="mt-1.5 text-[11px] leading-snug text-gray-700">
        {active === "all" ? ALL_MEANING : STATUS[active].meaning}
      </p>
    </div>
  );
}
