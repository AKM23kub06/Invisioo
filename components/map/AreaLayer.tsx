"use client";

import { useMemo } from "react";
import { ImageOverlay, Polygon, Tooltip } from "react-leaflet";
import { DISTRICTS, inDistrict } from "@/lib/districts";
import { drawField, type FieldPoint } from "@/lib/pinnField";
import { REGISTRY, type Aspect, type Compared } from "@/lib/registry";

export type AreaMode = "off" | "districts" | "zones";

const MIN_PLACES = 3; // по одной-двум точкам о районе судить нельзя
const GRAY = "#6b7280";
export const COMPARED: Record<Compared, { color: string; label: string }> = {
  1: { color: "#16a34a", label: "лучше среднего" },
  0: { color: "#f59e0b", label: "как в среднем" },
  [-1]: { color: "#dc2626", label: "хуже среднего" },
};

const percent = (x: number) => `${Math.round(x * 100)}%`;

// Цвет района — по городскому реестру (сотни объектов), отзывы людей показываем рядом.
export default function AreaLayer({
  mode,
  aspect,
  points,
}: {
  mode: AreaMode;
  aspect: Aspect;
  points: FieldPoint[];
}) {
  const reviews = useMemo(
    () =>
      DISTRICTS.map((d) => {
        const inside = points.filter((p) => inDistrict(d, p.lat, p.lng));
        if (inside.length < MIN_PLACES) return null;
        const mean = inside.reduce((s, p) => s + p.value, 0) / inside.length;
        return `отзывы: ${percent(mean)} (${inside.length})`;
      }),
    [points]
  );
  const field = useMemo(() => (mode === "zones" ? drawField(points) : null), [mode, points]);

  if (mode === "off") return null;
  return (
    <>
      {DISTRICTS.map((d, i) => {
        const filled = mode === "districts";
        const [score, compared] = REGISTRY[d.name].score[aspect];
        const { color, label } = COMPARED[compared];
        return (
          <Polygon
            // Leaflet не обновляет подпись сам, поэтому пересоздаём район при смене данных
            key={`${d.name}-${mode}-${aspect}-${reviews[i]}`}
            positions={d.ring}
            interactive={false}
            pathOptions={{
              color: filled ? color : GRAY,
              weight: 2,
              fillColor: color,
              fillOpacity: filled ? 0.28 : 0,
            }}
          >
            {filled && (
              <Tooltip permanent direction="center" className="district-label">
                <b>{d.name}</b>
                <br />
                {percent(score)} · {label}
                {reviews[i] && (
                  <>
                    <br />
                    {reviews[i]}
                  </>
                )}
              </Tooltip>
            )}
          </Polygon>
        );
      })}
      {field && <ImageOverlay url={field.url} bounds={field.bounds} opacity={1} />}
    </>
  );
}
