import type { RegistryItem } from "@/lib/registry";
import type { Answers, Detection, VotesByPlace } from "@/lib/features";
import type { Verified } from "@/lib/placeStatus";
import type { CheckItem, ReviewStatus } from "@/lib/verify";

export const MAX_PHOTOS = 4;
export const MAX_REVIEW_LENGTH = 2000;

export interface Review {
  id: string;
  author: string;
  rating: number;
  text: string;
  status: ReviewStatus;
  items: CheckItem[];
  photos: string[];
  photoCheck: "none" | "waiting" | "pending" | "done"; // waiting — модели ещё нет
  found: Detection[]; // итог проверки фото (объединение детекторов)
  models: ModelFindings[]; // что нашла на фото каждая модель из отчёта ML2
  textModels: TextModelResult[]; // что поняли из текста классическая модель и нейросеть
  createdAt: string;
}

export type ModelFindings = { model: string; kind: string; found: Detection[] };
export type TextModelResult = { model: string; kind: string; answers: Answers };

export interface MapPoint {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  photos: string[];
}

const MESSAGES: Record<string, string> = {
  not_configured: "База отзывов ещё не подключена. Сообщите команде INvisioo.",
  too_many_reviews: "Слишком много отзывов за час. Попробуйте позже.",
  photo_too_big: "Фото слишком большое. Выберите другое.",
  bad_photo: "Это фото не удалось прочитать. Выберите другое.",
  photo_upload_failed: "Фото не загрузилось. Попробуйте ещё раз.",
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Нет связи с сервером. Проверьте интернет.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok)
    throw new Error(MESSAGES[data.error] ?? "Что-то пошло не так. Попробуйте ещё раз.");
  return data as T;
}

export const fetchReviews = (placeId: string) =>
  request<{ reviews: Review[] }>(
    `/api/reviews?placeId=${encodeURIComponent(placeId)}`
  ).then((d) => d.reviews);

// Просит сервер посмотреть фото отзыва моделью
export const checkPhotos = (id: string) =>
  request<{ review: Review }>("/api/reviews/check", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  }).then((d) => d.review);

export const fetchVotes = () =>
  request<{ votes: VotesByPlace; verified: Record<string, Verified> }>("/api/reviews/summary");

// Название и адрес по координатам: человек их не вводит
export const fetchPlaceName = (lat: number, lng: number) =>
  request<{ place: { name: string; address: string } | null }>(
    `/api/place-name?lat=${lat}&lng=${lng}`
  ).then((d) => d.place);

// Что об этом здании записано в городском реестре
export const fetchRegistry = (lat: number, lng: number, address: string) =>
  request<{ items: RegistryItem[] }>(
    `/api/registry?${new URLSearchParams({ lat: String(lat), lng: String(lng), address })}`
  ).then((d) => d.items);

export const fetchPoints = () =>
  request<{ points: MapPoint[] }>("/api/points").then((d) => d.points);

export function sendReview(input: {
  placeId: string;
  newPoint: { lat: number; lng: number; shop: string } | null; // shop — название из реестра
  browserId: string;
  author: string;
  text: string;
  rating: number;
  answers: Answers;
  photos: Blob[];
}) {
  const form = new FormData();
  if (input.newPoint) {
    form.set("lat", String(input.newPoint.lat));
    form.set("lng", String(input.newPoint.lng));
    form.set("shop", input.newPoint.shop);
  } else {
    form.set("placeId", input.placeId);
  }
  form.set("browserId", input.browserId);
  form.set("author", input.author);
  form.set("text", input.text);
  form.set("rating", String(input.rating));
  form.set("answers", JSON.stringify(input.answers));
  input.photos.forEach((p, i) => form.append("photos", p, `${i + 1}.jpg`));
  return request<{ review: Review; point: MapPoint | null }>("/api/reviews", {
    method: "POST",
    body: form,
  });
}

// Уменьшает фото до отправки. Перерисовка заодно стирает из файла GPS и модель телефона.
export async function compressPhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const [side, quality] of [
      [1600, 0.82],
      [1280, 0.7],
      [1024, 0.6],
    ]) {
      const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * k));
      canvas.height = Math.max(1, Math.round(bitmap.height * k));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) =>
        canvas.toBlob(ok, "image/jpeg", quality)
      );
      if (blob && blob.size <= 1024 * 1024) return blob;
    }
  } finally {
    bitmap.close();
  }
  throw new Error(MESSAGES.photo_too_big);
}
