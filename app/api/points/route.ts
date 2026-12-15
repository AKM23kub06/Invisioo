import { NextResponse } from "next/server";
import { getSupabaseAdmin, REVIEW_PHOTOS_BUCKET } from "@/lib/supabaseAdmin";
import type { MapPoint } from "@/lib/reviews";

export const dynamic = "force-dynamic";

const PAGE = 1000;

// Все точки, которые люди отметили отзывами.
export async function GET() {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const points: MapPoint[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("map_points_visible")
      .select("id, name, address, lat, lng, photos")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("points GET", error);
      return NextResponse.json({ error: "db_error" }, { status: 500 });
    }
    for (const p of data)
      points.push({
        ...p,
        photos: p.photos.map(
          (path: string) =>
            db.storage.from(REVIEW_PHOTOS_BUCKET).getPublicUrl(path).data.publicUrl
        ),
      });
    if (data.length < PAGE) break;
  }
  return NextResponse.json({ points });
}
