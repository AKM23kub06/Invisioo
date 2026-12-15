import type { Profile } from "@/lib/routeProfiles";
import type { Facts, RoutePlan } from "@/lib/routeTypes";

const rules = new Intl.PluralRules("ru");
const count = (n: number, one: string, few: string, many: string) => {
  const r = rules.select(n);
  return `${n} ${r === "one" ? one : r === "few" ? few : many}`;
};

export const distance = (m: number) =>
  m < 1000 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toFixed(1).replace(".", ",")} км`;

const stairs = (n: number) => count(n, "лестница", "лестницы", "лестниц");
const noLight = (n: number) =>
  count(n, "переход без светофора", "перехода без светофора", "переходов без светофора");

// Чем обычная дорога хуже для этой категории
function worse(mine: Facts, usual: Facts): string[] {
  const out: string[] = [];
  if (usual.stairs > mine.stairs) out.push(stairs(usual.stairs));
  if (usual.steepMeters - mine.steepMeters > 15)
    out.push(`на ${distance(usual.steepMeters - mine.steepMeters)} больше крутых участков`);
  if (usual.roughMeters - mine.roughMeters > 30)
    out.push(`на ${distance(usual.roughMeters - mine.roughMeters)} больше плохой дороги`);
  if (usual.crossingsNoSignal > mine.crossingsNoSignal) out.push(noLight(usual.crossingsNoSignal));
  if (usual.turns - mine.turns >= 2)
    out.push(count(usual.turns, "поворот", "поворота", "поворотов") + ` вместо ${mine.turns}`);
  if (mine.tactileMeters - usual.tactileMeters > 30) out.push("меньше тактильной плитки");
  return out;
}

export function explain(profile: Profile, plan: RoutePlan): string {
  if (!plan.usual) return "Отличий не нашли: удобная для вас дорога здесь совпала с обычной.";
  const reasons = worse(plan.facts, plan.usual.facts);
  const longer = plan.facts.meters - plan.usual.facts.meters;
  const start =
    longer >= 10 ? `Обычная дорога короче на ${distance(longer)}` : "Обычная дорога почти такая же по длине";
  if (reasons.length) return `${start}, но на ней ${reasons.join(", ")}.`;
  return `${start}. ${profile.cares} Разница здесь небольшая.`;
}

// О чём предупредить: обойти не вышло
export function warnings(profile: Profile, plan: RoutePlan): string[] {
  const f = plan.facts;
  const legs = profile.cost.stairs > 100;
  const out: string[] = [];
  if (f.stairs)
    out.push(
      legs
        ? `Обойти не удалось: на пути ${stairs(f.stairs)}. Понадобится помощь.`
        : `На пути ${stairs(f.stairs)}.`
    );
  if (legs && f.stairsRamp) out.push("Есть лестница с пандусом: его уклон карта не знает.");
  if (legs && f.steepMeters > 15) out.push(`Крутых участков (больше 6%): ${distance(f.steepMeters)}.`);
  if (profile.id === "wheelchair") out.push("Высокие бордюры отмечены на карте не везде.");
  if (plan.engine === "valhalla" && !legs)
    out.push("В этой части города мы не знаем, где есть светофоры.");
  return out;
}

export function chips(profile: Profile, plan: RoutePlan): string[] {
  const f = plan.facts;
  const out = [f.stairs + f.stairsRamp ? stairs(f.stairs + f.stairsRamp) : "Лестниц на карте нет"];
  if (profile.cost.grade.length) out.push(`Уклон до ${f.maxGrade}%`);
  if (plan.engine === "own" && f.crossings) {
    out.push(count(f.crossings, "переход", "перехода", "переходов"));
    if (f.crossingsNoSignal) out.push(`Без светофора: ${f.crossingsNoSignal}`);
    if (profile.id === "vision") out.push(`Со звуком: ${f.crossingsSound}`);
  }
  if (profile.cost.turn) out.push(count(f.turns, "поворот", "поворота", "поворотов"));
  return out;
}
