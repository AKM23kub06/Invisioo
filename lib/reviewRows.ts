import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ensembleOnly, photoVersion } from "@/lib/detector";
import { FEATURE_IDS, type Answers, type Detection, type FeatureId } from "@/lib/features";
import type { ModelFindings, Review, TextModelResult } from "@/lib/reviews";
import { REVIEW_PHOTOS_BUCKET } from "@/lib/supabaseAdmin";
import { TEXT_CLASSIC_NAME, readTextClassic } from "@/lib/textClassic";
import { readText, textVersion } from "@/lib/textModel";
import { verify } from "@/lib/verify";

export const REVIEW_COLUMNS =
  "id, author_name, rating, body, features_yes, features_no, claims, text_answers, text_model, photos, detections, photo_model, created_at";

export type ReviewRow = {
  id: string;
  author_name: string;
  rating: number;
  body: string;
  features_yes: FeatureId[];
  features_no: FeatureId[];
  claims: Answers | null;
  text_answers: Answers | null;
  text_model: string | null;
  photos: string[];
  detections: Detection[] | null;
  photo_model: string | null;
  created_at: string;
};

export const toAnswers = (yes: FeatureId[], no: FeatureId[]): Answers =>
  Object.fromEntries([...yes.map((f) => [f, "yes"]), ...no.map((f) => [f, "no"])]);

// Если человек не отметил элемент, но написал о нём в тексте, берём ответ из текста.
// Если отметил — верим отметке, а расхождение покажет проверка.
export async function textFields(body: string, claims: Answers) {
  const text_answers = await readText(body);
  const all: Answers = { ...text_answers, ...claims };
  return {
    claims,
    text_answers,
    text_model: await textVersion(),
    features_yes: FEATURE_IDS.filter((f) => all[f] === "yes"),
    features_no: FEATURE_IDS.filter((f) => all[f] === "no"),
  };
}

// Старые отзывы и отзывы, проверенные прошлой версией модели, проверяются при первом показе.
export async function checkText(db: SupabaseClient, row: ReviewRow): Promise<ReviewRow> {
  if (row.text_model === (await textVersion())) return row;
  const fields = await textFields(
    row.body,
    row.claims ?? toAnswers(row.features_yes, row.features_no)
  );
  const { error } = await db.from("place_reviews").update(fields).eq("id", row.id);
  if (error) console.error("checkText", error);
  return { ...row, ...fields };
}

export async function toPublic(db: SupabaseClient, r: ReviewRow): Promise<Review> {
  const version = r.photos.length ? await photoVersion() : null;
  const checked = r.detections !== null && (!version || r.photo_model === version);
  const { status, items } = verify(
    toAnswers(r.features_yes, r.features_no),
    r.text_answers,
    r.detections
  );
  return {
    id: r.id,
    author: r.author_name,
    rating: r.rating,
    text: r.body,
    status,
    items,
    photoCheck: !r.photos.length ? "none" : checked ? "done" : version ? "pending" : "waiting",
    found: ensembleOnly(r.detections),
    models: checked ? byModel(r.detections) : [],
    textModels: await textModels(r),
    createdAt: r.created_at,
    photos: r.photos.map(
      (p) => db.storage.from(REVIEW_PHOTOS_BUCKET).getPublicUrl(p).data.publicUrl
    ),
  };
}

// Находки каждой модели в порядке отчёта. Запись cls "none" — модель посмотрела фото.
function byModel(found: Detection[] | null): ModelFindings[] {
  const out = new Map<string, ModelFindings>();
  for (const d of found ?? []) {
    if (!d.model) continue;
    const m = out.get(d.model) ?? { model: d.model, kind: d.kind ?? "", found: [] };
    if (d.cls !== "none") m.found.push(d);
    out.set(d.model, m);
  }
  return [...out.values()];
}

async function textModels(r: ReviewRow): Promise<TextModelResult[]> {
  if (!r.body.trim()) return [];
  const out: TextModelResult[] = [];
  const classic = await readTextClassic(r.body);
  if (classic) out.push({ model: TEXT_CLASSIC_NAME, kind: "классический ML", answers: classic });
  if (r.text_model?.startsWith("rubert"))
    out.push({ model: "rubert-tiny2", kind: "нейросеть", answers: r.text_answers ?? {} });
  return out;
}
