import type { Cost } from "@/lib/routeProfiles";
import type { Facts, Segment } from "@/lib/routeTypes";

// Общая цена дороги: ею пользуются и свой поиск пути, и выбор среди дорог Valhalla.

const STEEP = 6; // %, круче — трудно для коляски
// Короткие кусочки дают случайный уклон: высоты на карте приблизительные
const TRUSTED_GRADE_METERS = 8;

export function gradeTimes(cost: Cost, grade: number): number {
  const g = cost.downhillToo ? Math.abs(grade) : grade;
  let times = 1;
  for (const [over, t] of cost.grade) if (g > over) times = t;
  return times;
}

// Цена метра дороги, без разовых препятствий
export function meterCost(cost: Cost, s: Segment): number {
  let k = gradeTimes(cost, s.grade);
  if (s.rough) k *= cost.rough;
  if (s.tactile) k *= cost.tactile;
  if (s.kind === "avenue") k *= cost.avenue;
  else if (s.kind === "street") k *= 1.15;
  else if (s.kind === "yard") k *= 1.1;
  return k;
}

// Разовая цена: начали лестницу или переход
export function entryCost(cost: Cost, s: Segment): number {
  const across = s.across ? cost.crossing[s.across] : 0;
  return across + obstacleCost(cost, s);
}

function obstacleCost(cost: Cost, s: Segment): number {
  if (s.kind === "stairs") return cost.stairs;
  if (s.kind === "stairsRamp") return cost.stairsRamp;
  if (s.kind !== "crossing") return 0;
  const c = cost.crossing;
  const light = s.sound ? c.sound : s.signals ? c.signals : s.signals === null ? (c.signals + c.none) / 2 : c.none;
  return light + (s.kerbHigh ? cost.kerbHigh : 0);
}

const oneTime = (k: Segment["kind"]) => k === "stairs" || k === "stairsRamp" || k === "crossing";

const D = Math.PI / 180;
const bearing = (a: [number, number], b: [number, number]) =>
  Math.atan2((b[1] - a[1]) * Math.cos(a[0] * D), b[0] - a[0]) / D;
const turnAngle = (from: number, to: number) => ((to - from + 540) % 360) - 180;

export type Turn = { at: number; angle: number }; // номер куска, перед которым повернули

// Повороты по форме линии. Мелкие изгибы тротуара поворотами не считаем.
export function findTurns(line: [number, number][], segments: Segment[]): Turn[] {
  const turns: Turn[] = [];
  const LOOK = 12; // метров до и после точки
  const heading = (i: number, step: 1 | -1) => {
    let m = 0;
    let j = i;
    while (m < LOOK && j + step >= 0 && j + step < line.length) {
      m += segments[step === 1 ? j : j - 1].meters;
      j += step;
    }
    return step === 1 ? bearing(line[i], line[j]) : bearing(line[j], line[i]);
  };
  let since = Infinity;
  for (let i = 1; i < line.length - 1; i++) {
    since += segments[i - 1].meters;
    const angle = turnAngle(heading(i, -1), heading(i, 1));
    if (Math.abs(angle) >= 45 && since > 20) {
      turns.push({ at: i, angle });
      since = 0;
    }
  }
  return turns;
}

export function measure(cost: Cost, line: [number, number][], segments: Segment[]): Facts {
  const f: Facts = {
    meters: 0,
    minutes: 0,
    stairs: 0,
    stairsRamp: 0,
    steepMeters: 0,
    maxGrade: 0,
    roughMeters: 0,
    crossings: 0,
    crossingsNoSignal: 0,
    crossingsUnknown: 0,
    crossingsSound: 0,
    tactileMeters: 0,
    turns: findTurns(line, segments).length,
  };
  let seconds = 0;
  segments.forEach((s, i) => {
    f.meters += s.meters;
    seconds += (s.meters / cost.speed) * Math.min(2, Math.sqrt(gradeTimes(cost, s.grade)));
    if (s.meters >= TRUSTED_GRADE_METERS) f.maxGrade = Math.max(f.maxGrade, Math.abs(s.grade));
    if (Math.abs(s.grade) > STEEP) f.steepMeters += s.meters;
    if (s.rough) f.roughMeters += s.meters;
    if (s.tactile) f.tactileMeters += s.meters;
    if (s.across) {
      f.crossings++;
      seconds += 20;
      if (s.across === "none") f.crossingsNoSignal++;
    }
    // Переход из нескольких кусков подряд — один переход
    if (!oneTime(s.kind) || segments[i - 1]?.kind === s.kind) return;
    if (s.kind === "stairs") f.stairs++;
    else if (s.kind === "stairsRamp") f.stairsRamp++;
    else {
      f.crossings++;
      seconds += 20;
      if (s.sound) f.crossingsSound++;
      else if (s.signals === null) f.crossingsUnknown++;
      else if (!s.signals) f.crossingsNoSignal++;
    }
  });
  f.meters = Math.round(f.meters);
  f.minutes = Math.max(1, Math.round(seconds / 60));
  f.maxGrade = Math.round(f.maxGrade);
  return f;
}

// Полная цена готовой линии. times — поправка на доступные места рядом (около единицы).
export function totalCost(
  cost: Cost,
  line: [number, number][],
  segments: Segment[],
  times: (lat: number, lng: number) => number
): number {
  let sum = findTurns(line, segments).length * cost.turn;
  segments.forEach((s, i) => {
    const [lat, lng] = line[i];
    sum += s.meters * meterCost(cost, s) * times(lat, lng);
    if (s.across || (oneTime(s.kind) && segments[i - 1]?.kind !== s.kind)) sum += entryCost(cost, s);
    if (s.gate && !segments[i - 1]?.gate) sum += cost.gate;
  });
  return sum;
}

const meters = (m: number) => (m < 100 ? Math.max(5, Math.round(m / 5) * 5) : Math.round(m / 10) * 10);

// Простые указания: куда повернуть, где переход и лестница
export function describe(line: [number, number][], segments: Segment[]): string[] {
  const turns = new Map(findTurns(line, segments).map((t) => [t.at, t.angle]));
  const steps: string[] = [];
  let walked = 0;
  let name = "";
  const flush = () => {
    if (walked >= 5) steps.push(`Идите ${meters(walked)} м${name ? `, ${name}` : ""}.`);
    walked = 0;
    name = "";
  };
  segments.forEach((s, i) => {
    if (s.across) {
      flush();
      steps.push(
        s.across === "signals"
          ? "Перейдите улицу на светофоре."
          : "Перейдите улицу, светофора здесь нет, будьте внимательны."
      );
    }
    const angle = turns.get(i);
    if (angle !== undefined) {
      flush();
      steps.push(
        Math.abs(angle) > 150 ? "Развернитесь." : `Поверните ${angle > 0 ? "направо" : "налево"}.`
      );
    }
    if (oneTime(s.kind)) {
      if (segments[i - 1]?.kind !== s.kind) {
        flush();
        steps.push(
          s.kind === "stairs"
            ? "Осторожно, лестница."
            : s.kind === "stairsRamp"
              ? "Лестница, на карте рядом отмечен пандус."
              : s.sound
                ? "Переход, светофор со звуком."
                : s.signals
                  ? "Переход со светофором."
                  : s.signals === null
                    ? "Переход."
                    : "Переход без светофора, будьте внимательны."
        );
      }
      return;
    }
    if (s.name && s.name !== name && walked > 30) flush();
    if (s.name) name = s.name;
    walked += s.meters;
  });
  flush();
  steps.push("Вы на месте.");
  return steps;
}
