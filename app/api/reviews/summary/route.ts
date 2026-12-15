import { NextResponse } from "next/server";
import { isFeatureId, type PlaceVotes, type VotesByPlace } from "@/lib/features";
import type { Verified } from "@/lib/placeStatus";
import { checkText, REVIEW_COLUMNS, toAnswers, type ReviewRow } from "@/lib/reviewRows";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { verify } from "@/lib/verify";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAGE = 1000;
type Row = ReviewRow & { place_id: string; user_key: string };

// Сводка по всем местам: ответы «есть / нет» и отдельно — только из проверенных отзывов.
export async function GET() {
  const db = getSupabaseAdmin();
  if (!db) return NextResponse.json({ error: "not_configured" }, { status: 503 });

  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("place_reviews")
      .select(`${REVIEW_COLUMNS}, place_id, user_key`)
      .eq("hidden", false)
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("reviews summary", error);
      return NextResponse.json({ error: "db_error" }, { status: 500 });
    }
    rows.push(...(data as unknown as Row[]));
    if (data.length < PAGE) break;
  }

  const byPlace = new Map<string, Row[]>();
  for (const row of rows) {
    const checked = { ...row, ...(await checkText(db, row)) };
    byPlace.set(row.place_id, [...(byPlace.get(row.place_id) ?? []), checked]);
  }

  const votes: VotesByPlace = {};
  const verified: Record<string, Verified> = {};
  for (const [placeId, list] of byPlace) {
    votes[placeId] = count(list);
    const good = list.filter((r) => {
      const { status } = verify(
        toAnswers(r.features_yes, r.features_no),
        r.text_answers,
        r.detections
      );
      return status === "confirmed" || status === "photo" || status === "text";
    });
    if (good.length)
      verified[placeId] = {
        votes: count(good),
        rating: good.reduce((s, r) => s + r.rating, 0) / good.length,
        reviews: good.length,
      };
  }
  return NextResponse.json({ votes, verified });
}

// От одного человека считается только его последний ответ про каждый элемент.
function count(rows: Row[]): PlaceVotes {
  const last = new Map<string, "yes" | "no">();
  for (const r of rows) {
    for (const f of r.features_yes) last.set(`${r.user_key} ${f}`, "yes");
    for (const f of r.features_no) last.set(`${r.user_key} ${f}`, "no");
  }
  const out: PlaceVotes = {};
  for (const [key, answer] of last) {
    const f = key.split(" ")[1];
    if (isFeatureId(f)) (out[f] ??= { yes: 0, no: 0 })[answer]++;
  }
  return out;
}
