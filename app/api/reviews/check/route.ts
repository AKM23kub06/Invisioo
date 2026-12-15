import { NextRequest, NextResponse } from "next/server";
import { detect, photoModel } from "@/lib/detector";
import { REVIEW_COLUMNS, toPublic, type ReviewRow } from "@/lib/reviewRows";
import { getSupabaseAdmin, REVIEW_PHOTOS_BUCKET } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

// Проверяет фото одного отзыва. Повторный вызов ничего не пересчитывает.
export async function POST(req: NextRequest) {
  const db = getSupabaseAdmin();
  if (!db) return fail("not_configured", 503);

  const { id } = await req.json().catch(() => ({}));
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return fail("bad_request", 400);

  const { data, error } = await db
    .from("place_reviews")
    .select(REVIEW_COLUMNS)
    .eq("id", id)
    .eq("hidden", false)
    .maybeSingle();
  if (error) {
    console.error("check SELECT", error);
    return fail("db_error", 500);
  }
  if (!data) return fail("not_found", 404);

  let row = data as ReviewRow;
  const model = await photoModel();
  if (model && row.photos.length && row.photo_model !== model.version) {
    const photos: Uint8Array[] = [];
    for (const path of row.photos) {
      const file = await db.storage.from(REVIEW_PHOTOS_BUCKET).download(path);
      if (file.error) {
        console.error("check photo", file.error);
        return fail("photo_unavailable", 500);
      }
      photos.push(new Uint8Array(await file.data.arrayBuffer()));
    }
    const fields = { detections: await detect(photos), photo_model: model.version };
    const saved = await db.from("place_reviews").update(fields).eq("id", id);
    if (saved.error) {
      console.error("check UPDATE", saved.error);
      return fail("db_error", 500);
    }
    row = { ...row, ...fields };
  }
  return NextResponse.json({ review: await toPublic(db, row) });
}
