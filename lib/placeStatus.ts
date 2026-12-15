import { FEATURE_IDS, featureState, type FeatureId, type PlaceVotes } from "@/lib/features";

// unknown — отзывов нет или проверка не смогла их подтвердить
export type PlaceStatus = "accessible" | "partial" | "not" | "unknown";

export const STATUS: Record<
  PlaceStatus,
  { label: string; short: string; color: string; chip: string; meaning: string }
> = {
  accessible: {
    label: "Доступно",
    short: "Доступно",
    color: "#16a34a",
    chip: "bg-green-100 text-green-800",
    meaning: "Есть пандус или вход без ступеней, внутри почти всё нужное.",
  },
  partial: {
    label: "Частично доступно",
    short: "Частично",
    color: "#f59e0b",
    chip: "bg-yellow-100 text-yellow-900",
    meaning: "Попасть внутрь можно, но многого не хватает или люди ставят низкие оценки.",
  },
  not: {
    label: "Недоступно",
    short: "Недоступно",
    color: "#dc2626",
    chip: "bg-red-100 text-red-800",
    meaning: "Нет ни пандуса, ни входа без ступеней.",
  },
  unknown: {
    label: "Не проверено",
    short: "Не проверено",
    color: "#6b7280",
    chip: "bg-gray-200 text-gray-800",
    meaning: "Отзывов ещё нет, или из них непонятно, можно ли попасть внутрь.",
  },
};

export const STATUS_IDS = Object.keys(STATUS) as PlaceStatus[];

// Насколько место улучшает район: 1 — доступно, 0 — нет
export const STATUS_VALUE: Record<PlaceStatus, number | null> = {
  accessible: 1,
  partial: 0.5,
  not: 0,
  unknown: null,
};

// Сводка только по отзывам, которые подтвердила проверка текста или фото
export type Verified = { votes: PlaceVotes; rating: number; reviews: number };

// Главное — можно ли попасть внутрь. Остальное решает, полностью место доступно или частично.
export function statusFromReviews(
  inBase: (id: FeatureId) => boolean,
  verified: Verified | undefined
): PlaceStatus {
  if (!verified) return "unknown";
  const state = (id: FeatureId) => featureState(inBase(id), verified.votes[id]);

  const canEnter = state("ramp") === "yes" || state("step_free") === "yes";
  if (!canEnter)
    return state("ramp") === "no" || state("step_free") === "no" ? "not" : "unknown";

  const rest = FEATURE_IDS.filter((id) => id !== "ramp" && id !== "step_free").map(state);
  const yes = rest.filter((s) => s === "yes").length;
  const no = rest.filter((s) => s === "no").length;
  return no > yes || verified.rating <= 2 ? "partial" : "accessible";
}
