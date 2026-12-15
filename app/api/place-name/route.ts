import { NextRequest, NextResponse } from "next/server";
import { placeName } from "@/lib/geocode";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const lat = Number(q.get("lat") || NaN);
  const lng = Number(q.get("lng") || NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))
    return NextResponse.json({ error: "bad_point" }, { status: 400 });
  return NextResponse.json({ place: await placeName(round(lat), round(lng)) });
}

// ~1 метр: одинаковые нажатия берут ответ из кэша
const round = (v: number) => Math.round(v * 1e5) / 1e5;
