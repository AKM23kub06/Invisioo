// Единый список элементов доступности: карта, отзывы, API и YOLO берут его отсюда.

export const FEATURES = [
  { id: "ramp", label: "Пандус" },
  { id: "elevator", label: "Лифт" },
  { id: "call_button", label: "Кнопка вызова персонала" },
  { id: "tactile_paving", label: "Тактильная плитка" },
  { id: "curb_cut", label: "Съезд с бордюра" },
  { id: "disabled_parking", label: "Парковка для людей с инвалидностью" },
  { id: "accessible_toilet", label: "Доступный туалет" },
  { id: "step_free", label: "Вход без ступеней" },
] as const;

export type FeatureId = (typeof FEATURES)[number]["id"];

export const FEATURE_IDS = FEATURES.map((f) => f.id) as FeatureId[];

export const isFeatureId = (v: unknown): v is FeatureId =>
  typeof v === "string" && (FEATURE_IDS as string[]).includes(v);

// Порядок классов должен совпадать с names в data.yaml датасета.
export const YOLO_CLASSES = [
  "accessible_toilet",
  "call_button",
  "curb_cut",
  "disabled_parking",
  "elevator",
  "ramp",
  "stairs",
  "tactile_paving",
] as const;

export type YoloClass = (typeof YOLO_CLASSES)[number];

export const YOLO_LABELS: Record<YoloClass, string> = {
  accessible_toilet: "Доступный туалет",
  call_button: "Кнопка вызова персонала",
  curb_cut: "Съезд с бордюра",
  disabled_parking: "Парковка для людей с инвалидностью",
  elevator: "Лифт",
  ramp: "Пандус",
  stairs: "Ступени",
  tactile_paving: "Тактильная плитка",
};

export type Detection = { cls: YoloClass; confidence: number };

export type Answer = "yes" | "no";
export type Answers = Partial<Record<FeatureId, Answer>>;

// stairs — это барьер, а не удобство: найденные ступени означают «входа без ступеней нет».
export function answersFromDetections(found: Detection[]): Answers {
  const out: Answers = {};
  for (const d of found) {
    if (d.cls === "stairs") out.step_free = "no";
    else out[d.cls] = "yes";
  }
  return out;
}

export type VoteCount = { yes: number; no: number };
export type PlaceVotes = Partial<Record<FeatureId, VoteCount>>;
export type VotesByPlace = Record<string, PlaceVotes>;

export type FeatureState = "yes" | "no" | "unknown";

// Данные команды весят как два голоса, чтобы один случайный отзыв их не перебил.
const BASE_WEIGHT = 2;

export function featureState(
  inBase: boolean,
  votes: VoteCount | undefined
): FeatureState {
  const yes = (inBase ? BASE_WEIGHT : 0) + (votes?.yes ?? 0);
  const no = votes?.no ?? 0;
  if (yes === no) return "unknown";
  return yes > no ? "yes" : "no";
}
