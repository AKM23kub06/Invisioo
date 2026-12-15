// Посчитано скриптом eda/districts.py. Источник: реестр доступности Smart Almaty
// (opendata.smartalmaty.kz/inva), снимок 15.12.2026, 14273 обследованных объектов без повторов.
// Берём оценки для людей с нарушением опорно-двигательного аппарата: по кресло-коляске в реестре
// почти у всех объектов стоит одно и то же, и районы по ней не различить.
export type Aspect = "all" | "entrance" | "paths" | "service" | "toilet" | "territory";

export const ASPECTS: [Aspect, string][] = [
  ["all", "Всё вместе"],
  ["entrance", "Вход"],
  ["paths", "Проходы внутри"],
  ["service", "Зал и кассы"],
  ["toilet", "Туалет"],
  ["territory", "Территория"],
];

// Объект реестра в карточке места. levels — вход, проходы, зал, туалет, территория:
// 2 — доступно, 1 — частично, 0 — недоступно. Пустая строка — город ещё не проверял.
export type RegistryItem = { name: string; address: string; levels: string };
export const LEVEL_ASPECTS: Aspect[] = ["entrance", "paths", "service", "toilet", "territory"];

// Доступно = 1, частично = 0,5, недоступно = 0. Среднее по городу.
export const CITY: Record<Aspect, number> = {all: 0.7789, entrance: 0.5051, paths: 0.9533, service: 0.8712, toilet: 0.6518, territory: 0.9132};

// [среднее по району, сравнение с городом]: 1 — лучше, -1 — хуже, 0 — разница в пределах погрешности
export type Compared = -1 | 0 | 1;
export const REGISTRY: Record<
  string,
  { count: number; score: Record<Aspect, [number, Compared]> }
> = {
  "Алатауский район": {
    count: 1735,
    score: { all: [0.7866, 0], entrance: [0.5066, 0], paths: [0.9467, 0], service: [0.8876, 1], toilet: [0.679, 0], territory: [0.913, 0] },
  },
  "Алмалинский район": {
    count: 1681,
    score: { all: [0.7791, 0], entrance: [0.5065, 0], paths: [0.9604, 0], service: [0.8459, -1], toilet: [0.663, 0], territory: [0.9194, 0] },
  },
  "Ауэзовский район": {
    count: 2185,
    score: { all: [0.786, 0], entrance: [0.5055, 0], paths: [0.9634, 1], service: [0.8721, 0], toilet: [0.6673, 0], territory: [0.922, 0] },
  },
  "Бостандыкский район": {
    count: 2180,
    score: { all: [0.7709, -1], entrance: [0.5076, 0], paths: [0.9624, 1], service: [0.8686, 0], toilet: [0.603, -1], territory: [0.9131, 0] },
  },
  "Жетысуский район": {
    count: 1740,
    score: { all: [0.7935, 1], entrance: [0.5098, 0], paths: [0.9629, 1], service: [0.894, 1], toilet: [0.6776, 0], territory: [0.9233, 0] },
  },
  "Медеуский район": {
    count: 2282,
    score: { all: [0.775, 0], entrance: [0.5059, 0], paths: [0.968, 1], service: [0.878, 0], toilet: [0.6157, -1], territory: [0.9075, 0] },
  },
  "Наурызбайский район": {
    count: 732,
    score: { all: [0.7605, 0], entrance: [0.5041, 0], paths: [0.9201, -1], service: [0.8429, -1], toilet: [0.638, 0], territory: [0.8975, 0] },
  },
  "Турксибский район": {
    count: 1738,
    score: { all: [0.7704, 0], entrance: [0.4931, -1], paths: [0.914, -1], service: [0.8616, 0], toilet: [0.6833, 1], territory: [0.9002, 0] },
  },
};
