"use client";

import { useEffect } from "react";
import { CircleMarker, Polyline, useMap } from "react-leaflet";
import { latLngBounds } from "leaflet";
import { profileOf } from "@/lib/routeProfiles";
import type { RoutePlan } from "@/lib/routeTypes";

type Point = { lat: number; lng: number };

// Линия маршрута. Обычная дорога — серым пунктиром, чтобы видно было разницу.
export default function RouteLayer({
  plan,
  start,
  to,
}: {
  plan: RoutePlan | null;
  start: Point | null;
  to: Point;
}) {
  const map = useMap();

  useEffect(() => {
    if (!plan) return;
    const { x, y } = map.getSize();
    // Снизу панель маршрута, на большом экране справа ещё и меню
    map.fitBounds(latLngBounds([...plan.line, [to.lat, to.lng]]), {
      paddingTopLeft: [40, Math.min(150, y * 0.16)],
      paddingBottomRight: [x < 768 ? 40 : 310, y * 0.54],
      maxZoom: 17,
    });
  }, [plan, map, to.lat, to.lng]);

  const color = plan ? profileOf(plan.profile)!.color : "#0f5fb5";
  const line = plan?.line;
  return (
    <>
      {plan?.usual && (
        <Polyline
          key={`usual-${plan.profile}`}
          positions={plan.usual.line}
          pathOptions={{ color: "#4b5563", weight: 4, dashArray: "2 9" }}
          interactive={false}
        />
      )}
      {line && (
        <>
          <Polyline positions={line} pathOptions={{ color: "#fff", weight: 10 }} interactive={false} />
          <Polyline positions={line} pathOptions={{ color, weight: 6 }} interactive={false} />
          {/* От дороги до самой двери карта пути не знает */}
          <Polyline
            positions={[line[line.length - 1], [to.lat, to.lng]]}
            pathOptions={{ color, weight: 3, dashArray: "1 7" }}
            interactive={false}
          />
        </>
      )}
      {start && (
        <CircleMarker
          center={[start.lat, start.lng]}
          radius={8}
          pathOptions={{ color: "#fff", weight: 3, fillColor: color, fillOpacity: 1 }}
          interactive={false}
        />
      )}
    </>
  );
}
