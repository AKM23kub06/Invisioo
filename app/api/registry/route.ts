import { NextRequest, NextResponse } from "next/server";
import { registryAt } from "@/lib/registryPlaces";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const lat = Number(q.get("lat") || NaN);
  const lng = Number(q.get("lng") || NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))
    return NextResponse.json({ error: "bad_point" }, { status: 400 });
  try {
    const items = await registryAt(lat, lng, (q.get("address") ?? "").slice(0, 200));
    return NextResponse.json({ items });
  } catch (e) {
    console.error("registry", e);
    return NextResponse.json({ error: "registry_unavailable" }, { status: 500 });
  }
}
