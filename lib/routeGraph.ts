import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Cost } from "@/lib/routeProfiles";
import type { Segment } from "@/lib/routeTypes";
import { entryCost, meterCost } from "@/lib/routeCost";

// Свой поиск пути (A*) по графу Алмалинского района. Граф готовит routing/build_graph.py.

type File = { lat: number[]; lng: number[]; ele: number[]; lights: number[]; names: string[]; ways: number[] };

const KIND: Segment["kind"][] = [
  "path", "crossing", "stairs", "stairsRamp", "yard", "street", "street", "avenue",
];
const [ROUGH, TACTILE, SIDEWALK, SIGNALS, SOUND, KERB_HIGH, , GATE] = [1, 2, 4, 8, 16, 32, 64, 128];
const BIG = 6; // улицы крупнее двора: без тротуара идти опасно

type Graph = {
  lat: Float64Array;
  lng: Float64Array;
  segments: Segment[]; // в прямом направлении
  road: Uint8Array; // узел на крупной улице: 1 — без светофора, 2 — со светофором
  big: Uint8Array; // кусок сам идёт по крупной улице
  a: Int32Array;
  b: Int32Array;
  first: Int32Array; // куски, выходящие из узла: edges[first[n]] … edges[first[n + 1]]
  edges: Int32Array; // номер куска * 2 + направление (1 — обратно)
};

export type Found = { line: [number, number][]; segments: Segment[] };

const KM = 111_200;
const D = Math.PI / 180;
const dist = (lat1: number, lng1: number, lat2: number, lng2: number) =>
  Math.hypot((lat2 - lat1) * KM, (lng2 - lng1) * KM * Math.cos(((lat1 + lat2) / 2) * D));

let graph: Promise<Graph> | null = null;
const load = () =>
  (graph ??= readFile(join(process.cwd(), "data/graph.json"), "utf8").then(
    (t) => build(JSON.parse(t) as File),
    (e) => {
      graph = null;
      throw e;
    }
  ));

const undelta = (v: number[], scale: number) => {
  let sum = 0;
  return Float64Array.from(v, (d) => (sum += d) / scale);
};

function build(f: File): Graph {
  const lat = undelta(f.lat, 1e6);
  const lng = undelta(f.lng, 1e6);
  const ele = undelta(f.ele, 10);
  const segments: Segment[] = [];
  const from: number[] = [];
  const to: number[] = [];
  const big: number[] = [];
  const road = new Uint8Array(lat.length);
  let node = 0;
  for (let i = 0; i < f.ways.length; ) {
    const [kind, bits, name, count] = f.ways.slice(i, i + 4);
    i += 4;
    let prev = -1;
    for (let k = 0; k < count; k++) {
      node += f.ways[i++];
      if (prev >= 0 && prev !== node) {
        const meters = Math.max(0.1, dist(lat[prev], lng[prev], lat[node], lng[node]));
        segments.push({
          meters,
          // Большая улица с тротуаром — обычная дорога
          kind: kind >= BIG ? (bits & SIDEWALK ? "street" : "avenue") : KIND[kind],
          grade: ((ele[node] - ele[prev]) / Math.max(meters, 10)) * 100,
          rough: !!(bits & ROUGH),
          tactile: !!(bits & TACTILE),
          signals: !!(bits & SIGNALS),
          sound: !!(bits & SOUND),
          kerbHigh: !!(bits & KERB_HIGH),
          gate: !!(bits & GATE),
          name: f.names[name],
        });
        from.push(prev);
        to.push(node);
        big.push(kind >= BIG ? 1 : 0);
        if (kind >= BIG) road[prev] = road[node] = 1;
      }
      prev = node;
    }
  }
  for (const n of undelta(f.lights, 1)) if (road[n]) road[n] = 2;
  const first = new Int32Array(lat.length + 1);
  for (const n of [...from, ...to]) first[n + 1]++;
  for (let n = 0; n < lat.length; n++) first[n + 1] += first[n];
  const at = first.slice();
  const edges = new Int32Array(segments.length * 2);
  segments.forEach((_, e) => {
    edges[at[from[e]]++] = e * 2;
    edges[at[to[e]]++] = e * 2 + 1;
  });
  return {
    lat, lng, segments, first, edges, road,
    big: Uint8Array.from(big), a: Int32Array.from(from), b: Int32Array.from(to),
  };
}

// Ближайший узел дороги, где можно стоять
function nearest(g: Graph, lat: number, lng: number): { node: number; far: number } {
  let node = -1;
  let far = Infinity;
  for (let n = 0; n < g.lat.length; n++) {
    if (Math.abs(g.lat[n] - lat) > 0.003 || Math.abs(g.lng[n] - lng) > 0.004) continue;
    const d = dist(lat, lng, g.lat[n], g.lng[n]);
    if (d < far) [node, far] = [n, d];
  }
  return { node, far };
}

const SNAP = 150; // метров: дальше дороги нет, значит точка не в районе

// Очередь с приоритетом
class Heap {
  private keys: number[] = [];
  private items: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(key: number, item: number) {
    let i = this.keys.length;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= key) break;
      this.keys[i] = this.keys[p];
      this.items[i] = this.items[p];
      i = p;
    }
    this.keys[i] = key;
    this.items[i] = item;
  }
  pop(): number {
    const top = this.items[0];
    const key = this.keys.pop()!;
    const item = this.items.pop()!;
    const n = this.keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.keys[c + 1] < this.keys[c]) c++;
        if (this.keys[c] >= key) break;
        this.keys[i] = this.keys[c];
        this.items[i] = this.items[c];
        i = c;
      }
      this.keys[i] = key;
      this.items[i] = item;
    }
    return top;
  }
}

const turned = (s: Segment): Segment => ({ ...s, grade: -s.grade });

// times — поправка на доступные места рядом, не меньше minTimes: иначе A* может ошибиться.
export async function findPath(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  cost: Cost,
  times: (lat: number, lng: number) => number = () => 1,
  minTimes = 1
): Promise<Found | null> {
  const g = await load();
  const start = nearest(g, from.lat, from.lng);
  const goal = nearest(g, to.lat, to.lng);
  if (start.far > SNAP || goal.far > SNAP) return null;

  // Состояние — кусок дороги с направлением, а не узел: так видны повороты и начало лестницы.
  const n = g.segments.length * 2;
  const best = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const cheapest = Math.min(1, cost.tactile) * minTimes; // дешевле метра не бывает
  const left = (node: number) =>
    dist(g.lat[node], g.lng[node], g.lat[goal.node], g.lng[goal.node]) * cheapest;
  const head = (e: number) => (e & 1 ? g.a[e >> 1] : g.b[e >> 1]);
  const tail = (e: number) => (e & 1 ? g.b[e >> 1] : g.a[e >> 1]);
  const angle = (e: number) => {
    const [p, q] = [tail(e), head(e)];
    return Math.atan2((g.lng[q] - g.lng[p]) * Math.cos(g.lat[p] * D), g.lat[q] - g.lat[p]) / D;
  };
  // Пересекаем крупную улицу, а перехода на карте нет
  const across = (e: number, before: number): Segment["across"] => {
    if (before < 0) return undefined;
    const [x, y] = [e >> 1, before >> 1];
    const road = g.road[tail(e)];
    if (!road || g.big[x] || g.big[y]) return undefined;
    if (g.segments[x].kind === "crossing" || g.segments[y].kind === "crossing") return undefined;
    return road === 2 ? "signals" : "none";
  };
  const price = (e: number, before: number) => {
    const s = g.segments[e >> 1];
    const p = tail(e);
    const road = across(e, before);
    let c = s.meters * meterCost(cost, e & 1 ? turned(s) : s) * times(g.lat[p], g.lng[p]);
    const old = before < 0 ? null : g.segments[before >> 1];
    if (road) c += cost.crossing[road];
    if (old?.kind !== s.kind) c += entryCost(cost, s);
    if (s.gate && !old?.gate) c += cost.gate;
    if (cost.turn && before >= 0) {
      const t = Math.abs(((angle(e) - angle(before) + 540) % 360) - 180);
      if (t >= 45) c += cost.turn;
    }
    return c;
  };

  const heap = new Heap();
  const relax = (e: number, before: number, sum: number) => {
    const c = sum + price(e, before);
    if (c >= best[e]) return;
    best[e] = c;
    prev[e] = before;
    heap.push(c + left(head(e)), e);
  };
  if (start.node === goal.node) return null;
  for (let i = g.first[start.node]; i < g.first[start.node + 1]; i++) relax(g.edges[i], -1, 0);

  let last = -1;
  while (heap.size) {
    const e = heap.pop();
    if (done[e]) continue;
    done[e] = 1;
    const node = head(e);
    if (node === goal.node) {
      last = e;
      break;
    }
    for (let i = g.first[node]; i < g.first[node + 1]; i++) {
      const next = g.edges[i];
      if (next !== (e ^ 1) && !done[next]) relax(next, e, best[e]);
    }
  }
  if (last < 0) return null;

  const path: number[] = [];
  for (let e = last; e >= 0; e = prev[e]) path.push(e);
  path.reverse();
  return {
    line: [tail(path[0]), ...path.map(head)].map((x) => [g.lat[x], g.lng[x]]),
    segments: path.map((e, i) => ({
      ...(e & 1 ? turned(g.segments[e >> 1]) : g.segments[e >> 1]),
      across: i ? across(e, path[i - 1]) : undefined,
    })),
  };
}
