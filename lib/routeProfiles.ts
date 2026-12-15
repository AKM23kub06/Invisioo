import { featureState, type FeatureId, type FeatureState, type PlaceVotes } from "@/lib/features";

// Правила маршрута для каждой категории. Это наши предположения: их стоит проверить с экспертами.
// Цена считается в «условных метрах»: столько обычной ровной дороги человек прошёл бы вместо препятствия.
export type ProfileId =
  | "wheelchair"
  | "motor"
  | "temporary"
  | "vision"
  | "hearing"
  | "intellectual";

export type Cost = {
  speed: number; // м/с
  stairs: number; // за лестницу
  stairsRamp: number; // за лестницу, у которой на карте отмечен пандус
  grade: [over: number, times: number][]; // уклон больше N% — метр дороги дороже в K раз
  downhillToo: boolean; // спуск так же труден, как подъём
  rough: number; // плохое покрытие, во сколько раз дороже
  avenue: number; // большая улица без отмеченного тротуара
  crossing: { sound: number; signals: number; none: number }; // светофор со звуком, обычный, без светофора
  kerbHigh: number;
  tactile: number; // тактильная плитка, меньше единицы — дешевле
  gate: number; // турникет или блоки
  turn: number; // за поворот
};

export type Profile = {
  id: ProfileId;
  label: string;
  icon: string;
  color: string;
  cost: Cost;
  // Без этого в здание не попасть или в нём не сориентироваться. Хватает любого из списка.
  needs: FeatureId[];
  // Что ещё полезно: по этим элементам дорога мимо места становится лучше
  helps: FeatureId[];
  advice: string;
  cares: string; // что важно в пути
};

const icon = (id: ProfileId) => `/icons/categories/${id}.svg`;

export const PROFILES: Profile[] = [
  {
    id: "wheelchair",
    label: "Кресло-коляска",
    icon: icon("wheelchair"),
    color: "#15803d",
    cost: {
      speed: 0.9,
      stairs: 3000,
      stairsRamp: 120,
      grade: [[4, 1.5], [6, 3], [10, 8]],
      downhillToo: true,
      rough: 2,
      avenue: 3,
      crossing: { sound: 5, signals: 5, none: 20 },
      kerbHigh: 80,
      tactile: 1,
      gate: 400,
      turn: 0,
    },
    needs: ["ramp", "step_free"],
    helps: ["elevator", "accessible_toilet", "curb_cut", "disabled_parking"],
    advice: "Советуем пойти с сопровождающим, который поможет на входе.",
    cares: "Избегаем лестниц, уклонов больше 6% и плохого покрытия.",
  },
  {
    id: "motor",
    label: "Опорно-двигательный аппарат",
    icon: icon("motor"),
    color: "#b45309",
    cost: {
      speed: 0.8,
      stairs: 250,
      stairsRamp: 120,
      grade: [[4, 1.3], [7, 2], [10, 3]],
      downhillToo: true,
      rough: 1.4,
      avenue: 2.5,
      crossing: { sound: 5, signals: 5, none: 20 },
      kerbHigh: 20,
      tactile: 1,
      gate: 60,
      turn: 0,
    },
    needs: ["step_free", "ramp"],
    helps: ["elevator", "accessible_toilet", "disabled_parking"],
    advice: "Советуем взять с собой того, кто поможет подняться.",
    cares: "Ищем короткую дорогу без лишних лестниц и крутых подъёмов.",
  },
  {
    id: "temporary",
    label: "Временная травма",
    icon: icon("temporary"),
    color: "#be123c",
    cost: {
      speed: 0.8,
      stairs: 350,
      stairsRamp: 200,
      grade: [[5, 1.3], [8, 2]],
      downhillToo: true,
      rough: 1.5,
      avenue: 2.5,
      crossing: { sound: 5, signals: 5, none: 20 },
      kerbHigh: 25,
      tactile: 1,
      gate: 80,
      turn: 0,
    },
    needs: ["step_free", "ramp"],
    helps: ["elevator", "disabled_parking"],
    advice: "С костылями или гипсом лучше пойти с кем-то.",
    cares: "Ищем самую короткую дорогу без лестниц.",
  },
  {
    id: "vision",
    label: "Нарушение зрения",
    icon: icon("vision"),
    color: "#1d4ed8",
    cost: {
      speed: 0.9,
      stairs: 60,
      stairsRamp: 60,
      grade: [],
      downhillToo: false,
      rough: 1.4,
      avenue: 4,
      crossing: { sound: 10, signals: 50, none: 160 },
      kerbHigh: 10,
      tactile: 0.7,
      gate: 60,
      turn: 12,
    },
    needs: ["tactile_paving", "call_button"],
    helps: ["tactile_paving", "call_button", "elevator"],
    advice: "Советуем пойти с сопровождающим или заранее позвонить, чтобы вас встретили.",
    cares: "Выбираем переходы со светофором, лучше со звуком, тактильную плитку и меньше поворотов.",
  },
  {
    id: "hearing",
    label: "Нарушение слуха",
    icon: icon("hearing"),
    color: "#7e22ce",
    cost: {
      speed: 1.2,
      stairs: 10,
      stairsRamp: 10,
      grade: [],
      downhillToo: false,
      rough: 1.1,
      avenue: 3,
      crossing: { sound: 5, signals: 5, none: 90 },
      kerbHigh: 0,
      tactile: 1,
      gate: 20,
      turn: 0,
    },
    needs: ["call_button"],
    helps: ["call_button"],
    advice: "Советуем заранее написать в это место или подготовить вопрос текстом на телефоне.",
    cares: "Избегаем переходов без светофора: машину там можно не услышать.",
  },
  {
    id: "intellectual",
    label: "Интеллектуальная инвалидность",
    icon: icon("intellectual"),
    color: "#0f766e",
    cost: {
      speed: 1,
      stairs: 20,
      stairsRamp: 20,
      grade: [],
      downhillToo: false,
      rough: 1.1,
      avenue: 3,
      crossing: { sound: 15, signals: 15, none: 120 },
      kerbHigh: 0,
      tactile: 1,
      gate: 60,
      turn: 35,
    },
    needs: ["call_button"],
    helps: ["call_button"],
    advice: "Советуем пойти с близким человеком или заранее попросить, чтобы вас встретили.",
    cares: "Ищем простую дорогу: меньше поворотов и переходов без светофора.",
  },
];

// Обычный пешеход — с ним сравниваем
export const WALKER: Cost = {
  speed: 1.3,
  stairs: 10,
  stairsRamp: 10,
  grade: [],
  downhillToo: false,
  rough: 1,
  avenue: 1.5,
  crossing: { sound: 5, signals: 5, none: 10 },
  kerbHigh: 0,
  tactile: 1,
  gate: 5,
  turn: 0,
};

export const profileOf = (id: string) => PROFILES.find((p) => p.id === id);

// Что знаем о здании для категории: yes — нужное есть, no — точно нет, unknown — данных нет
export function entryState(
  profile: Profile,
  has: (id: FeatureId) => boolean,
  votes: PlaceVotes | undefined
): FeatureState {
  const states = profile.needs.map((id) => featureState(has(id), votes?.[id]));
  if (states.includes("yes")) return "yes";
  return states.includes("no") ? "no" : "unknown";
}

// Насколько место полезно категории: доля нужных ей элементов среди известных. null — ничего не знаем.
export function placeValue(
  profile: Profile,
  has: (id: FeatureId) => boolean,
  votes: PlaceVotes | undefined
): number | null {
  const ids = [...new Set([...profile.needs, ...profile.helps])];
  const known = ids
    .map((id) => featureState(has(id), votes?.[id]))
    .filter((s) => s !== "unknown");
  return known.length ? known.filter((s) => s === "yes").length / known.length : null;
}

const NAME: Partial<Record<FeatureId, [is: string, no: string]>> = {
  ramp: ["пандус", "пандуса"],
  step_free: ["вход без ступеней", "входа без ступеней"],
  tactile_paving: ["тактильная плитка", "тактильной плитки"],
  call_button: ["кнопка вызова персонала", "кнопки вызова персонала"],
};

// Что написать в окошке перед дорогой. null — нужное в здании есть.
export function entryWarning(
  profile: Profile,
  has: (id: FeatureId) => boolean,
  votes: PlaceVotes | undefined
): { title: string; text: string } | null {
  if (entryState(profile, has, votes) === "yes") return null;
  const state = (id: FeatureId) => featureState(has(id), votes?.[id]);
  const no = profile.needs.filter((id) => state(id) === "no").map((id) => NAME[id]![1]);
  const unknown = profile.needs.filter((id) => state(id) === "unknown").map((id) => NAME[id]![0]);
  const ask = `Мы не знаем, есть ли здесь ${unknown.join(" или ")}. Лучше уточнить заранее.`;
  if (!no.length) return { title: "Про это место мало данных", text: ask };
  const call =
    state("call_button") === "yes" ? " У входа есть кнопка вызова персонала: можно попросить помощь." : "";
  return {
    title: no.length > 1 ? `Здесь нет ни ${no.join(", ни ")}` : `Здесь нет ${no[0]}`,
    text: `${profile.advice}${call}${unknown.length ? ` ${ask}` : ""}`,
  };
}
