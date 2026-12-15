"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, Star, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import FeatureIcon from "@/components/ui/FeatureIcon";
import ReviewChecks from "@/components/reviews/ReviewChecks";
import { FEATURES, type Answers } from "@/lib/features";
import {
  checkPhotos,
  compressPhoto,
  fetchReviews,
  MAX_PHOTOS,
  MAX_REVIEW_LENGTH,
  sendReview,
  type MapPoint,
  type Review,
} from "@/lib/reviews";

type Photo = { key: string; blob: Blob; url: string };

const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Что-то пошло не так. Попробуйте ещё раз.";

export default function PlaceReviews({
  placeId,
  newPoint,
  browserId,
  onSaved,
  onOpenPhoto,
}: {
  placeId: string;
  newPoint: { lat: number; lng: number; name: string } | null; // точки ещё нет в базе
  browserId: string | null;
  onSaved: (point: MapPoint | null) => void;
  onOpenPhoto: (src: string) => void;
}) {
  const uid = useId();
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [pointName, setPointName] = useState(newPoint?.name ?? "");
  const [author, setAuthor] = useState("");
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [answers, setAnswers] = useState<Answers>({});
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const photosRef = useRef<Photo[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(
    () => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)),
    []
  );

  const isNew = newPoint !== null;
  useEffect(() => {
    let alive = true;
    (isNew ? Promise.resolve([]) : fetchReviews(placeId)).then(
      (r) => alive && setReviews(r),
      (e) => alive && setLoadError(errorText(e))
    );
    return () => {
      alive = false;
    };
  }, [placeId, isNew]);

  // Фото смотрит сервер, по одному отзыву за раз. Свежие идут первыми.
  const pendingId = reviews?.find((r) => r.photoCheck === "pending")?.id;
  useEffect(() => {
    if (!pendingId) return;
    let alive = true;
    const replace = (change: (r: Review) => Review) =>
      setReviews((prev) => prev?.map((r) => (r.id === pendingId ? change(r) : r)) ?? prev);
    checkPhotos(pendingId).then(
      (checked) => alive && replace(() => checked),
      (e) => {
        console.error("Проверка фото:", e);
        // Следующий, кто откроет отзыв, запустит проверку снова
        if (alive) replace((r) => ({ ...r, photoCheck: "waiting" }));
      }
    );
    return () => {
      alive = false;
    };
  }, [pendingId]);

  const addPhotos = async (files: File[]) => {
    setMessage(null);
    const room = MAX_PHOTOS - photos.length;
    if (files.length > room)
      setMessage({ ok: false, text: `Можно добавить не больше ${MAX_PHOTOS} фото.` });

    for (const file of files.slice(0, room)) {
      let blob: Blob;
      try {
        blob = await compressPhoto(file);
      } catch {
        setMessage({
          ok: false,
          text: `Не удалось прочитать «${file.name}». Выберите фото в JPG или PNG.`,
        });
        continue;
      }
      setPhotos((prev) => [
        ...prev,
        { key: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) },
      ]);
    }
  };

  const removePhoto = (key: string) =>
    setPhotos((prev) => {
      const gone = prev.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      return prev.filter((p) => p.key !== key);
    });

  const submit = async () => {
    if (!rating) return setMessage({ ok: false, text: "Поставьте оценку от 1 до 5 звёзд." });
    if (!text.trim()) return setMessage({ ok: false, text: "Напишите пару слов о месте." });

    setSending(true);
    setMessage(null);
    try {
      const { review, point } = await sendReview({
        placeId,
        newPoint: newPoint && { ...newPoint, name: pointName.trim() },
        browserId: browserId ?? "",
        author: author.trim(),
        text: text.trim(),
        rating,
        answers,
        photos: photos.map((p) => p.blob),
      });
      setReviews((prev) => [review, ...(prev ?? [])]);
      setLoadError(null);
      photos.forEach((p) => URL.revokeObjectURL(p.url));
      setPhotos([]);
      setText("");
      setRating(0);
      setAnswers({});
      setMessage({
        ok: true,
        text: point
          ? "Спасибо! Точка появилась на карте, отзыв видят все."
          : "Спасибо! Отзыв сохранён, его видят все.",
      });
      onSaved(point);
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3 text-sm">
      <div className="border rounded-xl p-3 bg-white space-y-3">
        <h4 className="font-semibold">Оставить отзыв</h4>

        {isNew && (
          <div>
            <label htmlFor={`${uid}-point`} className="block text-xs text-gray-700 mb-1">
              Что это за место? (можно не указывать)
            </label>
            <input
              id={`${uid}-point`}
              value={pointName}
              maxLength={100}
              onChange={(e) => setPointName(e.target.value)}
              placeholder="Например: аптека на Абая, переход у метро"
              className="w-full border rounded-lg px-3 py-2"
            />
          </div>
        )}

        <div>
          <label htmlFor={`${uid}-name`} className="block text-xs text-gray-700 mb-1">
            Имя (можно не указывать)
          </label>
          <input
            id={`${uid}-name`}
            value={author}
            maxLength={60}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Анонимно"
            className="w-full border rounded-lg px-3 py-2"
          />
        </div>

        <fieldset>
          <legend className="text-xs text-gray-700 mb-1">Ваша оценка</legend>
          <div className="flex">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`${n} из 5`}
                aria-pressed={rating === n}
                onClick={() => setRating(n)}
                className="p-1.5"
              >
                <Star
                  aria-hidden
                  className={`w-7 h-7 ${
                    n <= rating ? "fill-yellow-400 text-yellow-500" : "text-gray-400"
                  }`}
                />
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor={`${uid}-text`} className="block text-xs text-gray-700 mb-1">
            Отзыв
          </label>
          <textarea
            id={`${uid}-text`}
            value={text}
            maxLength={MAX_REVIEW_LENGTH}
            onChange={(e) => setText(e.target.value)}
            placeholder="Например: пандус есть, но крутой, без помощи не подняться"
            className="w-full border rounded-lg px-3 py-2 resize-none h-20"
          />
        </div>

        <div>
          <p className="text-xs text-gray-700 mb-1">
            Фото входа, пандуса, лифта (до {MAX_PHOTOS}). Постарайтесь, чтобы в кадр не
            попали лица людей.
          </p>
          <div className="flex flex-wrap gap-2">
            {photos.map((p, i) => (
              <div key={p.key} className="relative">
                <img
                  src={p.url}
                  alt={`Фото ${i + 1}`}
                  className="w-20 h-20 rounded-lg object-cover border"
                />
                <button
                  type="button"
                  aria-label={`Убрать фото ${i + 1}`}
                  onClick={() => removePhoto(p.key)}
                  className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" aria-hidden />
                </button>
              </div>
            ))}
            {photos.length < MAX_PHOTOS && (
              <label className="w-20 h-20 rounded-lg border border-dashed border-gray-400 flex flex-col items-center justify-center gap-1 text-[11px] text-gray-700 cursor-pointer hover:bg-gray-50 focus-within:ring-2 focus-within:ring-[#177ee1]">
                <Camera className="w-5 h-5" aria-hidden />
                Добавить
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    void addPhotos(files);
                  }}
                />
              </label>
            )}
          </div>
        </div>

        <fieldset>
          <legend className="text-xs text-gray-700 mb-1">
            Что здесь есть? Если не знаете, пропустите
          </legend>
          <ul className="divide-y">
            {FEATURES.map((f) => (
              <li key={f.id} className="flex items-center gap-2 py-1.5">
                <FeatureIcon id={f.id} className="w-4 h-4 text-gray-600" />
                <span className="flex-1 text-xs">{f.label}</span>
                {(["yes", "no"] as const).map((a) => {
                  const on = answers[f.id] === a;
                  const word = a === "yes" ? "Есть" : "Нет";
                  return (
                    <button
                      key={a}
                      type="button"
                      aria-label={`${f.label}: ${word.toLowerCase()}`}
                      aria-pressed={on}
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [f.id]: on ? undefined : a }))
                      }
                      className={`min-w-12 px-2 py-1.5 rounded-lg border text-xs ${
                        on
                          ? a === "yes"
                            ? "bg-green-700 border-green-700 text-white"
                            : "bg-red-700 border-red-700 text-white"
                          : "border-gray-300 text-gray-800 hover:bg-gray-100"
                      }`}
                    >
                      {word}
                    </button>
                  );
                })}
              </li>
            ))}
          </ul>
        </fieldset>

        <Button
          className="w-full bg-[#177ee1] hover:bg-[#0f6ac4] text-white rounded-xl"
          disabled={sending}
          onClick={submit}
        >
          {sending ? "Сохраняем…" : "Отправить отзыв"}
        </Button>
        {message && (
          <p
            role={message.ok ? "status" : "alert"}
            className={message.ok ? "text-green-700" : "text-red-700"}
          >
            {message.text}
          </p>
        )}
      </div>

      <h4 className="font-semibold">
        Отзывы{reviews?.length ? ` (${reviews.length})` : ""}
      </h4>
      {loadError && <p className="text-red-700">{loadError}</p>}
      {!reviews && !loadError && <p className="text-gray-600">Загружаем отзывы…</p>}
      {reviews?.length === 0 && (
        <p className="text-gray-600">Пока нет отзывов. Будьте первым.</p>
      )}
      {reviews?.map((r) => (
        <article key={r.id} className="border border-gray-200 rounded-xl p-3 bg-gray-50">
          <div className="flex justify-between gap-2">
            <span className="font-semibold break-words min-w-0">{r.author}</span>
            <span
              role="img"
              aria-label={`Оценка ${r.rating} из 5`}
              className="text-yellow-600 shrink-0"
            >
              {"★".repeat(r.rating)}
              {"☆".repeat(5 - r.rating)}
            </span>
          </div>
          <time dateTime={r.createdAt} className="text-xs text-gray-600">
            {new Date(r.createdAt).toLocaleDateString("ru-RU")}
          </time>
          <p className="mt-1 whitespace-pre-wrap break-words">{r.text}</p>
          <ReviewChecks review={r} />
          {r.photos.length > 0 && (
            <div className="mt-2 flex gap-2 overflow-x-auto">
              {r.photos.map((src, i) => (
                <button
                  key={src}
                  type="button"
                  aria-label={`Открыть фото ${i + 1} из отзыва`}
                  onClick={() => onOpenPhoto(src)}
                  className="shrink-0"
                >
                  <img src={src} alt="" className="w-20 h-20 rounded-lg object-cover border" />
                </button>
              ))}
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
