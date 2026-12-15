import "server-only";
import type { Segment } from "@/lib/routeTypes";
import type { Found } from "@/lib/routeGraph";

// Дороги по остальному городу строит открытый сервер Valhalla: https://valhalla.github.io/valhalla/
const SERVER = process.env.VALHALLA_URL ?? "https://valhalla1.openstreetmap.de";
const ALTERNATES = 2;

async function ask<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${SERVER}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "INvisioo accessibility map (https://invisioo-d5zl.vercel.app)",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`valhalla ${path} ${res.status}`);
  return res.json();
}

type Trip = { legs: { shape: string }[] };
type Edge = {
  length: number; // км
  use?: string;
  unpaved?: boolean;
  surface?: string;
  weighted_grade?: number;
  sidewalk?: string;
  road_class?: string;
  names?: string[];
  begin_shape_index: number;
  end_shape_index: number;
};

// Сжатая линия Google, шесть знаков после запятой
function decode(shape: string): [number, number][] {
  const line: [number, number][] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = () => {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = shape.charCodeAt(i++) - 63;
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (i < shape.length) {
    lat += next();
    lng += next();
    line.push([lat / 1e6, lng / 1e6]);
  }
  return line;
}

const ROUGH = new Set(["dirt", "gravel", "path", "impassable"]);

function kindOf(e: Edge): Segment["kind"] {
  if (e.use === "steps") return "stairs";
  if (e.use === "pedestrian_crossing") return "crossing";
  if (/footway|sidewalk|pedestrian|path|cycleway|mountain_bike/.test(e.use ?? "")) return "path";
  if (/service|living_street|alley|driveway|parking|track/.test(e.use ?? "")) return "yard";
  const big = /motorway|trunk|primary|secondary|tertiary/.test(e.road_class ?? "");
  return big && (!e.sidewalk || e.sidewalk === "none") ? "avenue" : "street";
}

const KM = 111_200;
const meters = ([a, b]: [number, number], [c, d]: [number, number]) =>
  Math.hypot((c - a) * KM, (d - b) * KM * Math.cos((a * Math.PI) / 180));

async function withDetails(shape: string): Promise<Found> {
  const line = decode(shape);
  const { edges } = await ask<{ edges: Edge[] }>("trace_attributes", {
    encoded_polyline: shape,
    costing: "pedestrian",
    shape_match: "walk_or_snap",
    filters: {
      action: "include",
      attributes: [
        "edge.length", "edge.use", "edge.unpaved", "edge.surface", "edge.weighted_grade",
        "edge.sidewalk", "edge.road_class", "edge.names",
        "edge.begin_shape_index", "edge.end_shape_index",
      ],
    },
  });
  const segments: Segment[] = [];
  for (let i = 0, k = 0; i < line.length - 1; i++) {
    while (k < edges.length - 1 && edges[k].end_shape_index <= i) k++;
    const e = edges[k];
    segments.push({
      meters: Math.max(0.1, meters(line[i], line[i + 1])),
      kind: kindOf(e),
      grade: e.weighted_grade ?? 0,
      rough: ROUGH.has(e.surface ?? ""),
      tactile: false,
      signals: null,
      sound: false,
      kerbHigh: false,
      gate: false,
      name: e.names?.[0] ?? "",
    });
  }
  return { line, segments };
}

// Несколько разных дорог. Для коляски просим и её режим, и обычный: так выбор больше.
export async function variants(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  avoidStairs: boolean
): Promise<Found[]> {
  const route = (options: object) =>
    ask<{ trip: Trip; alternates?: { trip: Trip }[] }>("route", {
      locations: [from, to].map((p) => ({ lat: p.lat, lon: p.lng })),
      costing: "pedestrian",
      costing_options: { pedestrian: options },
      alternates: ALTERNATES,
      directions_type: "none",
    }).then((r) => [r.trip, ...(r.alternates ?? []).map((a) => a.trip)]);

  const trips = await route({});
  if (avoidStairs)
    trips.push(
      ...(await route({ type: "wheelchair", max_grade: 10, step_penalty: 600, use_hills: 0 }))
    );
  const shapes = [...new Set(trips.map((t) => t.legs[0].shape))].slice(0, 5);
  // По очереди: сервер общий и бесплатный
  const found: Found[] = [];
  for (const s of shapes) found.push(await withDetails(s));
  return found;
}
