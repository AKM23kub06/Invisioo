import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { isFeatureId, type VotesByPlace } from "@/lib/features";

export const dynamic = "force-dynamic";

const PAGE = 1000;

// Сводка «есть / нет» по всем местам сразу — для фильтров на карте.
export async function GET() {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const votes: VotesByPlace = {};
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("place_feature_votes")
      .select("place_id, feature, yes_count, no_count")
      .order("place_id")
      .order("feature")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("reviews summary", error);
      return NextResponse.json({ error: "db_error" }, { status: 500 });
    }
    for (const row of data) {
      if (!isFeatureId(row.feature)) continue;
      (votes[row.place_id] ??= {})[row.feature] = {
        yes: row.yes_count,
        no: row.no_count,
      };
    }
    if (data.length < PAGE) break;
  }
  return NextResponse.json({ votes });
}
