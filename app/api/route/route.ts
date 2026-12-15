import { NextRequest, NextResponse } from "next/server";
import { planRoute } from "@/lib/routePlan";
import { profileOf } from "@/lib/routeProfiles";
import type { RouteRequest } from "@/lib/routeTypes";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_KM = 25;
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

const isPoint = (p: unknown): p is { lat: number; lng: number } => {
  const { lat, lng } = (p ?? {}) as { lat?: unknown; lng?: unknown };
  return (
    typeof lat === "number" && typeof lng === "number" && Math.abs(lat) <= 85 && Math.abs(lng) <= 180
  );
};

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Partial<RouteRequest> | null;
  if (!body || !isPoint(body.from) || !isPoint(body.to) || !profileOf(String(body.profile)))
    return fail("bad_request", 400);
  const { from, to } = body;
  const km = Math.hypot((from.lat - to.lat) * 111, (from.lng - to.lng) * 81);
  if (km > MAX_KM) return fail("too_far", 400);

  const places = (Array.isArray(body.places) ? body.places : [])
    .filter((p) => isPoint(p) && typeof p.value === "number" && p.value >= 0 && p.value <= 1)
    .slice(0, 500);
  try {
    const route = await planRoute({ from, to, profile: body.profile!, places });
    return route ? NextResponse.json({ route }) : fail("not_found", 404);
  } catch (e) {
    console.error("route", e);
    return fail("route_unavailable", 502);
  }
}
