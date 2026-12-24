import {
  FEATURE_IDS,
  type Answer,
  type Answers,
  type Detection,
  type FeatureId,
} from "@/lib/features";

// agree — проверка подтвердила ответ человека, conflict — противоречит ему
export type Mark = "agree" | "conflict" | null;
export type CheckItem = { id: FeatureId; claim: Answer; photo: Mark; text: Mark };

export type ReviewStatus = "confirmed" | "photo" | "text" | "conflict" | "none";

// Фото доказывает только то, что на нём видно. «Не вижу лифт» не значит «лифта нет»,
// поэтому ответ «нет» фотография опровергнуть может, а подтвердить — не может.
// Исключение — ступени: если они на фото есть, входа без ступеней нет.
function photoMark(id: FeatureId, claim: Answer, found: Detection[]): Mark {
  if (id === "step_free") {
    if (!found.some((d) => d.cls === "stairs")) return null;
    return claim === "no" ? "agree" : "conflict";
  }
  if (!found.some((d) => d.cls === id)) return null;
  return claim === "yes" ? "agree" : "conflict";
}

export function verify(
  answers: Answers,
  textAnswers: Answers | null,
  found: Detection[] | null
): { status: ReviewStatus; items: CheckItem[] } {
  const final = (found ?? []).filter((d) => !d.model); // итог проверки, без отдельных моделей
  const items = FEATURE_IDS.flatMap((id): CheckItem[] => {
    const claim = answers[id];
    if (!claim) return [];
    const said = textAnswers?.[id];
    return [
      {
        id,
        claim,
        photo: photoMark(id, claim, final),
        text: said ? (said === claim ? "agree" : "conflict") : null,
      },
    ];
  });

  const photo = items.some((i) => i.photo === "agree");
  const text = items.some((i) => i.text === "agree");
  const conflict = items.some((i) => i.photo === "conflict" || i.text === "conflict");

  const status: ReviewStatus = conflict
    ? "conflict"
    : items.some((i) => i.photo === "agree" && i.text === "agree")
      ? "confirmed"
      : photo
        ? "photo"
        : text
          ? "text"
          : "none";
  return { status, items };
}
