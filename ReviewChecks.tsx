import { BadgeCheck, Check, Clock, TriangleAlert } from "lucide-react";
import { FEATURES, YOLO_LABELS, type Detection } from "@/lib/features";
import type { Review } from "@/lib/reviews";
import type { Mark } from "@/lib/verify";

const labelOf = (id: string) => FEATURES.find((f) => f.id === id)?.label ?? id;

const KIND: Record<string, string> = {
  "классический ML": "text-gray-500",
  мостик: "text-amber-700",
  нейросеть: "text-blue-700",
  детектор: "text-green-700",
  сегментация: "text-purple-700",
};

const detectionText = (d: Detection) =>
  d.cls === "none" ? "" : `${YOLO_LABELS[d.cls].toLowerCase()} — ${Math.round(d.confidence * 100)}%`;

const CHIP = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";

function Result({ name, mark }: { name: string; mark: Mark }) {
  if (!mark) return null;
  const ok = mark === "agree";
  const Icon = ok ? Check : TriangleAlert;
  return (
    <span
      className={`inline-flex items-center gap-0.5 ${ok ? "text-green-800" : "text-amber-800"}`}
    >
      <Icon className="w-3 h-3" aria-hidden />
      {name}
      <span className="sr-only">{ok ? "подтверждает" : "не совпадает"}</span>
    </span>
  );
}

export default function ReviewChecks({ review }: { review: Review }) {
  const { status, items, photoCheck, found, models = [], textModels = [] } = review;

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {status === "confirmed" && (
          <span className={`${CHIP} bg-green-700 text-white`}>
            <BadgeCheck className="w-3.5 h-3.5" aria-hidden /> Подтверждён: фото и текст
          </span>
        )}
        {status === "photo" && (
          <span className={`${CHIP} bg-green-100 text-green-800`}>
            <Check className="w-3.5 h-3.5" aria-hidden /> Подтверждён по фото
          </span>
        )}
        {status === "text" && (
          <span className={`${CHIP} bg-green-100 text-green-800`}>
            <Check className="w-3.5 h-3.5" aria-hidden /> Подтверждён по тексту
          </span>
        )}
        {status === "conflict" && (
          <span className={`${CHIP} bg-amber-100 text-amber-900`}>
            <TriangleAlert className="w-3.5 h-3.5" aria-hidden /> Есть расхождение
          </span>
        )}
        {(photoCheck === "pending" || photoCheck === "waiting") && (
          <span className={`${CHIP} bg-gray-200 text-gray-800`}>
            <Clock className="w-3.5 h-3.5" aria-hidden />
            {photoCheck === "pending" ? "ИИ проверяет фото…" : "Фото ждёт проверки"}
          </span>
        )}
      </div>

      {items.length > 0 && (
        <ul className="text-xs space-y-0.5">
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap gap-x-2">
              <span className={i.claim === "yes" ? "text-green-800" : "text-red-800"}>
                {labelOf(i.id)}: {i.claim === "yes" ? "есть" : "нет"}
              </span>
              <Result name="фото" mark={i.photo} />
              <Result name="текст" mark={i.text} />
            </li>
          ))}
        </ul>
      )}
      {found.length > 0 && (
        <p className="text-xs text-gray-700">
          На фото (итог трёх детекторов): {found.map(detectionText).join(", ")}
        </p>
      )}
      {photoCheck === "done" && found.length === 0 && (
        <p className="text-xs text-gray-700">
          ИИ не разглядел на фото пандус, лифт или другие элементы. Это не значит, что их нет.
        </p>
      )}
      {models.length > 0 && (
        <details className="text-xs text-gray-700">
          <summary className="cursor-pointer font-semibold text-gray-800">
            Что нашла на фото каждая модель ({models.length})
          </summary>
          <ul className="mt-1 space-y-0.5">
            {models.map((m) => (
              <li key={m.model}>
                <span className="font-semibold">{m.model}</span>{" "}
                <span className={KIND[m.kind] ?? "text-gray-500"}>· {m.kind}</span>:{" "}
                {m.found.length ? m.found.map(detectionText).join(", ") : "ничего не нашла"}
              </li>
            ))}
          </ul>
        </details>
      )}
      {textModels.length > 0 && (
        <details className="text-xs text-gray-700">
          <summary className="cursor-pointer font-semibold text-gray-800">
            Что поняли из текста модели ({textModels.length})
          </summary>
          <ul className="mt-1 space-y-0.5">
            {textModels.map((m) => {
              const said = Object.entries(m.answers);
              return (
                <li key={m.model}>
                  <span className="font-semibold">{m.model}</span>{" "}
                  <span className={KIND[m.kind] ?? "text-gray-500"}>· {m.kind}</span>:{" "}
                  {said.length
                    ? said.map(([id, a]) => `${labelOf(id).toLowerCase()} — ${a === "yes" ? "есть" : "нет"}`).join(", ")
                    : "ничего не поняла про доступность"}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
