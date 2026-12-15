"use client";

import { useEffect, useState } from "react";
import { Landmark, TriangleAlert } from "lucide-react";
import { ASPECTS, LEVEL_ASPECTS, type RegistryItem } from "@/lib/registry";
import { fetchRegistry } from "@/lib/reviews";
import type { PlaceStatus } from "@/lib/placeStatus";

const LEVEL: Record<string, { label: string; color: string }> = {
  "2": { label: "доступно", color: "#16a34a" },
  "1": { label: "частично", color: "#f59e0b" },
  "0": { label: "недоступно", color: "#dc2626" },
};
const ASPECT_LABEL = Object.fromEntries(ASPECTS);
const SHOWN = 3;

// Вход в реестре и вход по проверенным отзывам. null — не спорят или сравнить нельзя.
function conflict(items: RegistryItem[], status: PlaceStatus): string | null {
  const entrances = new Set(items.filter((i) => i.levels).map((i) => i.levels[0]));
  if (entrances.size !== 1) return null;
  const [city] = entrances;
  if (status === "not" && city !== "0")
    return `По отзывам внутрь не попасть, а в реестре вход ${city === "2" ? "доступен" : "доступен частично"}. Место стоит проверить.`;
  if (status === "accessible" && city === "0")
    return "По отзывам место доступно, а в реестре вход недоступен. Место стоит проверить.";
  return null;
}

export default function RegistryCard({
  lat,
  lng,
  address,
  status,
  name,
  onPick,
}: {
  lat: number;
  lng: number;
  address: string;
  status: PlaceStatus;
  name: string;
  onPick?: (name: string) => void; // новая точка: можно выбрать, о каком заведении отзыв
}) {
  const [items, setItems] = useState<RegistryItem[]>([]);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchRegistry(lat, lng, address).then(
      (r) => alive && setItems(r),
      (e) => console.error("Реестр:", e)
    );
    return () => {
      alive = false;
    };
  }, [lat, lng, address]);

  if (!items.length) return null;
  // Знаем, какое это заведение, — показываем первым и сравниваем только с ним
  const own = items.filter((i) => i.name === name);
  const list = [...own, ...items.filter((i) => i.name !== name)];
  const warning = conflict(own.length ? own : items, status);
  return (
    <section className="mb-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
      <h4 className="flex items-center gap-1.5 font-semibold">
        <Landmark className="h-4 w-4" aria-hidden /> В этом здании по реестру города
      </h4>
      {onPick && (
        <p className="mt-1 text-xs text-gray-700">
          Отзыв об одном из этих мест? Нажмите на него, название подставится само.
        </p>
      )}
      <ul className="mt-2 space-y-2">
        {list.slice(0, all ? undefined : SHOWN).map((i) => (
          <li key={i.name}>
            {onPick ? (
              <button
                type="button"
                aria-pressed={i.name === name}
                onClick={() => onPick(i.name === name ? "" : i.name)}
                className={`rounded-lg border px-2 py-1 text-left font-medium break-words ${
                  i.name === name
                    ? "border-[#0f5fb5] bg-[#0f5fb5] text-white"
                    : "border-gray-300 bg-white hover:bg-gray-100"
                }`}
              >
                {i.name}
              </button>
            ) : (
              <p className="font-medium break-words">{i.name}</p>
            )}
            {i.levels ? (
              <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-700">
                {LEVEL_ASPECTS.map((a, n) => (
                  <span key={a} className="inline-flex items-center gap-1">
                    <span
                      aria-hidden
                      className="h-2 w-2 rounded-full"
                      style={{ background: LEVEL[i.levels[n]]?.color }}
                    />
                    {ASPECT_LABEL[a]}: {LEVEL[i.levels[n]]?.label}
                  </span>
                ))}
              </p>
            ) : (
              <p className="text-xs text-gray-700">Город ещё не проверял</p>
            )}
          </li>
        ))}
      </ul>
      {items.length > SHOWN && (
        <button
          type="button"
          onClick={() => setAll(!all)}
          className="mt-2 text-xs font-semibold text-[#0f5fb5] underline"
        >
          {all ? "Свернуть" : `Показать все (${items.length})`}
        </button>
      )}
      {warning && (
        <p className="mt-2 flex gap-1.5 rounded-lg bg-amber-100 px-2 py-1.5 text-xs text-amber-900">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden /> {warning}
        </p>
      )}
      <p className="mt-2 text-[11px] text-gray-600">
        Smart Almaty, 15.12.2026. Оценка для людей с нарушением опорно-двигательного аппарата. Она
        бывает неточной, поэтому ваш отзыв важен.
      </p>
    </section>
  );
}
