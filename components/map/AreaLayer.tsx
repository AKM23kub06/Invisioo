"use client";

import { useMemo } from "react";
import { ImageOverlay, Polygon, Tooltip } from "react-leaflet";
import { DISTRICTS, inDistrict } from "@/lib/districts";
import { drawField, scoreColor, type FieldPoint } from "@/lib/pinnField";

export type AreaMode = "off" | "districts" | "zones";

const MIN_PLACES = 3; // по одной-двум точкам о районе судить нельзя
const GRAY = "#6b7280";

export default function AreaLayer({ mode, points }: { mode: AreaMode; points: FieldPoint[] }) {
  const districts = useMemo(
    () =>
      DISTRICTS.map((d) => {
        const inside = points.filter((p) => inDistrict(d, p.lat, p.lng));
        const score = inside.reduce((s, p) => s + p.value, 0) / (inside.length || 1);
        return { ...d, count: inside.length, score, known: inside.length >= MIN_PLACES };
      }),
    [points]
  );
  const field = useMemo(() => (mode === "zones" ? drawField(points) : null), [mode, points]);

  if (mode === "off") return null;
  return (
    <>
      {districts.map((d) => {
        const color = d.known ? `rgb(${scoreColor(d.score).join(",")})` : GRAY;
        const filled = mode === "districts";
        return (
          <Polygon
            // Leaflet не обновляет подпись сам, поэтому пересоздаём район при смене данных
            key={`${d.name}-${mode}-${d.count}-${d.score}`}
            positions={d.ring}
            interactive={false}
            pathOptions={{
              color: filled ? color : GRAY,
              weight: 2,
              fillColor: color,
              fillOpacity: filled ? (d.known ? 0.3 : 0.12) : 0,
            }}
          >
            {filled && (
              <Tooltip permanent direction="center" className="district-label">
                <b>{d.name}</b>
                <br />
                {d.known ? `${Math.round(d.score * 100)}% · мест: ${d.count}` : `мало данных · мест: ${d.count}`}
              </Tooltip>
            )}
          </Polygon>
        );
      })}
      {field && <ImageOverlay url={field.url} bounds={field.bounds} opacity={1} />}
    </>
  );
}
