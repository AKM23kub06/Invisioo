import "server-only";
import { fieldAt, type FieldPoint } from "@/lib/pinnField";
import { WALKER, profileOf, type Cost, type Profile } from "@/lib/routeProfiles";
import { describe, measure, totalCost } from "@/lib/routeCost";
import { findPath, type Found } from "@/lib/routeGraph";
import { variants } from "@/lib/routeValhalla";
import type { RoutePlan, RouteRequest } from "@/lib/routeTypes";

// «Зоны» PINN — только подсказка, поэтому меняют цену дороги не больше чем на 15%.
const ZONE = 0.15;
const MAX_DETOUR = 1.2; // ради доступных мест рядом крюк не больше 20%

const zoneTimes = (places: FieldPoint[]) => {
  if (!places.length) return () => 1;
  return (lat: number, lng: number) => {
    const { score, evidence } = fieldAt(places, lat, lng);
    return 1 - ZONE * (2 * score - 1) * Math.min(1, evidence);
  };
};

const length = (f: Found) => f.segments.reduce((s, x) => s + x.meters, 0);

// Доля линии, которая идёт там же, где другая: совпавшие дороги не сравниваем
function sameWay(a: Found, b: Found): boolean {
  const key = ([x, y]: [number, number]) => `${x.toFixed(5)},${y.toFixed(5)}`;
  const points = new Set(b.line.map(key));
  const common = a.line.filter((p) => points.has(key(p))).length;
  return common / a.line.length > 0.9 && Math.abs(length(a) - length(b)) < 25;
}

function plan(
  engine: RoutePlan["engine"],
  profile: Profile,
  best: Found,
  usual: Found,
  count: number
): RoutePlan {
  const facts = measure(profile.cost, best.line, best.segments);
  const other = measure(profile.cost, usual.line, usual.segments);
  // Дорога та же, но с лестницей в одном месте — это уже другая дорога
  const same =
    sameWay(best, usual) &&
    facts.stairs === other.stairs &&
    facts.crossingsNoSignal === other.crossingsNoSignal;
  return {
    engine,
    profile: profile.id,
    line: best.line,
    facts,
    usual: same ? null : { line: usual.line, facts: other },
    variants: count,
    steps: describe(best.line, best.segments),
  };
}

export async function planRoute(req: RouteRequest): Promise<RoutePlan | null> {
  const profile = profileOf(req.profile)!;
  const times = zoneTimes(req.places);

  const usual = await findPath(req.from, req.to, WALKER);
  if (usual) {
    const plain = (await findPath(req.from, req.to, profile.cost))!;
    const zoned = (await findPath(req.from, req.to, profile.cost, times, 1 - ZONE))!;
    const best = length(zoned) <= length(plain) * MAX_DETOUR ? zoned : plain;
    const count = [usual, plain, zoned].filter(
      (f, i, all) => all.findIndex((x) => sameWay(x, f)) === i
    ).length;
    return plan("own", profile, best, usual, count);
  }

  const found = await variants(req.from, req.to, profile.cost.stairs > 100);
  if (!found.length) return null;
  const cheapest = (cost: Cost, t: (lat: number, lng: number) => number) =>
    found
      .map((f) => ({ f, c: totalCost(cost, f.line, f.segments, t) }))
      .reduce((a, b) => (b.c < a.c ? b : a)).f;
  return plan("valhalla", profile, cheapest(profile.cost, times), cheapest(WALKER, () => 1), found.length);
}
