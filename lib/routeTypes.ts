import type { ProfileId } from "@/lib/routeProfiles";

// Один кусок дороги между соседними точками линии
export type Segment = {
  meters: number;
  kind: "path" | "crossing" | "stairs" | "stairsRamp" | "yard" | "street" | "avenue";
  grade: number; // %, плюс — подъём
  rough: boolean;
  tactile: boolean;
  signals: boolean | null; // null — карта не знает
  sound: boolean;
  kerbHigh: boolean;
  gate: boolean;
  // Перед этим куском пересекли крупную улицу там, где переход на карте не отмечен
  across?: "signals" | "none";
  name: string;
};

export type Facts = {
  meters: number;
  minutes: number;
  stairs: number; // лестниц на пути
  stairsRamp: number;
  steepMeters: number; // метров с уклоном больше 6%
  maxGrade: number;
  roughMeters: number;
  crossings: number;
  crossingsNoSignal: number;
  crossingsUnknown: number;
  crossingsSound: number;
  tactileMeters: number;
  turns: number;
};

export type RoutePlan = {
  engine: "own" | "valhalla";
  profile: ProfileId;
  line: [number, number][];
  facts: Facts;
  usual: { line: [number, number][]; facts: Facts } | null; // обычная дорога, null — совпала
  variants: number; // сколько дорог сравнили
  steps: string[];
};

export type RouteRequest = {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  profile: ProfileId;
  places: { lat: number; lng: number; value: number }[]; // полезность мест для этой категории
};
