import { createHash, randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { getSupabaseAdmin, REVIEW_PHOTOS_BUCKET } from "@/lib/supabaseAdmin";
import { FEATURE_IDS, type Answers } from "@/lib/features";
import {
  checkText,
  REVIEW_COLUMNS,
  textFields,
  toPublic,
  type ReviewRow,
} from "@/lib/reviewRows";
import { placeName } from "@/lib/geocode";
import { registryAt } from "@/lib/registryPlaces";
import { MAX_PHOTOS, MAX_REVIEW_LENGTH } from "@/lib/reviews";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_PHOTO_BYTES = 1024 * 1024;
const HOUR = 60 * 60 * 1000;
const LIMIT_PER_USER = 10;
const LIMIT_PER_IP = 60; // с запасом: в вузе или на конкурсе у всех один общий IP

const fail = (error: string, status: number) =>
  NextResponse.json({ error }, { status });

const hash = (value: string) =>
  createHash("sha256")
    .update(`${process.env.SUPABASE_SERVICE_ROLE_KEY}:${value}`)
    .digest("hex")
    .slice(0, 40);

const isJpeg = (b: Uint8Array) =>
  b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

function parseJson(raw: FormDataEntryValue | null): unknown {
  if (typeof raw !== "string") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const placeId = req.nextUrl.searchParams.get("placeId");
  if (!placeId) return fail("place_required", 400);

  const db = getSupabaseAdmin();
  if (!db) return fail("not_configured", 503);

  const { data, error } = await db
    .from("place_reviews")
    .select(REVIEW_COLUMNS)
    .eq("place_id", placeId)
    .eq("hidden", false)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    console.error("reviews GET", error);
    return fail("db_error", 500);
  }
  const reviews = [];
  for (const row of data as ReviewRow[])
    reviews.push(await toPublic(db, await checkText(db, row)));
  return NextResponse.json({ reviews });
}

export async function POST(req: NextRequest) {
  const db = getSupabaseAdmin();
  if (!db) return fail("not_configured", 503);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("bad_request", 400);
  }

  const str = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v.trim() : "";
  };

  // Либо отзыв к готовому месту, либо новая точка: тогда приходят координаты.
  const isNewPoint = form.has("lat") || form.has("lng");
  const lat = Number(str("lat") || NaN);
  const lng = Number(str("lng") || NaN);
  if (isNewPoint && !(Math.abs(lat) <= 90 && Math.abs(lng) <= 180))
    return fail("bad_point", 400);
  const newPoint = isNewPoint
    ? {
        id: `pt_${randomUUID()}`,
        name: "Точка на карте", // настоящее название подставим перед записью
        address: "",
        lat,
        lng,
      }
    : null;

  const placeId = newPoint?.id ?? str("placeId");
  const text = str("text");
  const rating = Number(str("rating"));
  const browserId = str("browserId");

  if (!placeId || placeId.length > 100) return fail("place_required", 400);
  if (!text || text.length > MAX_REVIEW_LENGTH) return fail("bad_text", 400);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    return fail("bad_rating", 400);

  const sent = (parseJson(form.get("answers")) ?? {}) as Record<string, unknown>;
  const claims: Answers = {};
  for (const f of FEATURE_IDS) {
    const a = sent[f];
    if (a === "yes" || a === "no") claims[f] = a;
  }
  const checked = await textFields(text, claims);

  // Email берём из подписанной сессии, а не из формы: форму можно подделать.
  const token = await getToken({ req, secret: process.env.NEXTAUTH_SECRET });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const identity = token?.email
    ? `user:${token.email}`
    : browserId
      ? `browser:${browserId.slice(0, 100)}`
      : `ip:${ip}`;
  const userKey = hash(identity);
  const ipKey = hash(`ip:${ip}`);
  const author = (str("author") || "Анонимно").slice(0, 60);

  const files = form.getAll("photos").filter((f): f is File => f instanceof File);
  if (files.length > MAX_PHOTOS) return fail("too_many_photos", 400);
  const photos: Uint8Array[] = [];
  for (const f of files) {
    if (f.size > MAX_PHOTO_BYTES) return fail("photo_too_big", 413);
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (!isJpeg(bytes)) return fail("bad_photo", 400);
    photos.push(bytes);
  }

  const since = new Date(Date.now() - HOUR).toISOString();
  const recent = (column: "user_key" | "ip_key", value: string) =>
    db
      .from("place_reviews")
      .select("id", { count: "exact", head: true })
      .eq(column, value)
      .gte("created_at", since);
  const [byUser, byIp] = await Promise.all([
    recent("user_key", userKey),
    recent("ip_key", ipKey),
  ]);
  if (byUser.error || byIp.error) {
    console.error("reviews limit", byUser.error ?? byIp.error);
    return fail("db_error", 500);
  }
  if ((byUser.count ?? 0) >= LIMIT_PER_USER || (byIp.count ?? 0) >= LIMIT_PER_IP)
    return fail("too_many_reviews", 429);

  const id = randomUUID();
  const bucket = db.storage.from(REVIEW_PHOTOS_BUCKET);
  const paths: string[] = [];
  const cleanup = async () => {
    if (paths.length) await bucket.remove(paths);
    if (newPoint) await db.from("map_points").delete().eq("id", newPoint.id);
  };

  for (const [i, bytes] of photos.entries()) {
    const path = `${id}/${i + 1}.jpg`;
    const { error } = await bucket.upload(path, bytes, {
      contentType: "image/jpeg",
    });
    if (error) {
      console.error("reviews photo", error);
      await cleanup();
      return fail("photo_upload_failed", 500);
    }
    paths.push(path);
  }

  if (newPoint) {
    const round = (v: number) => Math.round(v * 1e5) / 1e5;
    const place = await placeName(round(lat), round(lng));
    if (place) {
      newPoint.name = place.name.slice(0, 100);
      newPoint.address = place.address.slice(0, 200);
    }
    // Магазин человек выбрал из списка. Берём его, только если он правда есть в этом здании
    const shop = str("shop");
    if (shop) {
      try {
        const items = await registryAt(lat, lng, newPoint.address);
        if (items.some((i) => i.name === shop)) newPoint.name = shop.slice(0, 100);
      } catch (e) {
        console.error("Реестр:", e);
      }
    }
    const { error } = await db.from("map_points").insert(newPoint);
    if (error) {
      console.error("points INSERT", error);
      await cleanup();
      return fail("db_error", 500);
    }
  }

  const { data, error } = await db
    .from("place_reviews")
    .insert({
      id,
      place_id: placeId,
      author_name: author,
      user_key: userKey,
      ip_key: ipKey,
      rating,
      body: text,
      photos: paths,
      ...checked,
    })
    .select(REVIEW_COLUMNS)
    .single();

  if (error) {
    console.error("reviews INSERT", error);
    await cleanup();
    return fail("db_error", 500);
  }
  const review = await toPublic(db, data as ReviewRow);
  return NextResponse.json(
    { review, point: newPoint && { ...newPoint, photos: review.photos } },
    { status: 201 }
  );
}
