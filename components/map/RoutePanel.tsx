"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Volume2, X } from "lucide-react";
import { FEATURES, featureState, type FeatureId, type VotesByPlace } from "@/lib/features";
import {
  PROFILES,
  entryState,
  entryWarning,
  placeValue,
  profileOf,
  type ProfileId,
} from "@/lib/routeProfiles";
import { chips, distance, explain, warnings } from "@/lib/routeExplain";
import type { RoutePlan, RouteRequest } from "@/lib/routeTypes";

type Point = { lat: number; lng: number };
type Goal = Point & { id: string; name: string; category: string };

const ERRORS: Record<string, string> = {
  too_far: "Начало слишком далеко: пешие маршруты строим до 25 км. Выберите точку ближе.",
  not_found: "Дорогу до этого места не нашли. Попробуйте другую точку начала.",
};
const FAILED = "Сейчас маршрут не построился. Попробуйте ещё раз через минуту.";
const FAR_WALK = 2000; // дальше — напомним про инвотакси
const TAXI = "https://taplink.cc/invataxi.kz";

const metersBetween = (a: Point, b: Point) =>
  Math.hypot((a.lat - b.lat) * 111_200, (a.lng - b.lng) * 81_000);

const blue = "rounded-xl bg-[#0f5fb5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0b4a8f]";
const plain =
  "rounded-xl border border-gray-400 bg-white px-4 py-2.5 text-sm font-semibold text-gray-900 hover:bg-gray-100";

export default function RoutePanel<P extends Goal>({
  to,
  places,
  has,
  votes,
  start,
  onStart,
  picking,
  onPicking,
  plan,
  onPlan,
  onOther,
  onClose,
}: {
  to: P;
  places: P[];
  has: (p: P, id: FeatureId) => boolean;
  votes: VotesByPlace;
  start: Point | null;
  onStart: (p: Point) => void;
  picking: boolean;
  onPicking: (on: boolean) => void;
  plan: RoutePlan | null;
  onPlan: (p: RoutePlan | null) => void;
  onOther: (id: string) => void;
  onClose: () => void;
}) {
  const [profileId, setProfileId] = useState<ProfileId | null>(remembered);
  const [asking, setAsking] = useState(false); // окошко с советом
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      request.current?.abort();
      window.speechSynthesis?.cancel();
    },
    []
  );

  const profile = profileId ? profileOf(profileId)! : null;
  const warning = profile && entryWarning(profile, (id) => has(to, id), votes[to.id]);

  const reset = () => {
    request.current?.abort();
    window.speechSynthesis?.cancel();
    setBusy(false);
    setError("");
    onPlan(null);
  };

  const choose = (id: ProfileId) => {
    reset();
    setProfileId(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };

  const locate = () => {
    reset();
    if (!navigator.geolocation) return setError("Браузер не отдаёт местоположение. Выберите точку на карте.");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => onStart({ lat: coords.latitude, lng: coords.longitude }),
      () => setError("Не удалось узнать, где вы. Выберите точку на карте."),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 }
    );
  };

  const build = async () => {
    if (!profile || !start) return;
    setAsking(false);
    reset();
    setBusy(true);
    const abort = (request.current = new AbortController());
    const body: RouteRequest = {
      from: start,
      to: { lat: to.lat, lng: to.lng },
      profile: profile.id,
      places: places.flatMap((p) => {
        const value = placeValue(profile, (id) => has(p, id), votes[p.id]);
        return value === null ? [] : [{ lat: p.lat, lng: p.lng, value }];
      }),
    };
    try {
      const res = await fetch("/api/route", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: abort.signal,
      });
      const data = (await res.json()) as { route?: RoutePlan; error?: string };
      if (!data.route) throw new Error(data.error);
      onPlan(data.route);
      if (profile.id === "vision") speak(data.route);
    } catch (e) {
      if (abort.signal.aborted) return;
      console.error("Маршрут:", e);
      setError(ERRORS[(e as Error).message] ?? FAILED);
    }
    setBusy(false);
  };

  if (picking)
    return (
      <div
        role="status"
        className="absolute bottom-6 left-1/2 z-20 flex w-[92%] max-w-md -translate-x-1/2 items-center gap-3 rounded-2xl bg-white p-3 text-gray-900 shadow-2xl"
      >
        <MapPin className="h-5 w-5 shrink-0 text-[#0f5fb5]" aria-hidden />
        <p className="flex-1 text-sm">Нажмите на карту там, откуда идёте.</p>
        <button type="button" className="p-2 text-sm font-semibold underline" onClick={() => onPicking(false)}>
          Отмена
        </button>
      </div>
    );

  const similar = () => {
    if (!profile) return [];
    const same = (p: P) => (p.category === to.category && !p.id.startsWith("pt_") ? 0 : 1);
    return places
      .filter((p) => p.id !== to.id && entryState(profile, (id) => has(p, id), votes[p.id]) === "yes")
      .map((p) => ({ p, far: metersBetween(to, p) }))
      .sort((a, b) => same(a.p) - same(b.p) || a.far - b.far)
      .slice(0, 3);
  };

  const missing =
    plan && profile
      ? FEATURES.filter(
          (f) => profile.helps.includes(f.id) && featureState(has(to, f.id), votes[to.id]?.[f.id]) === "no"
        )
      : [];

  return (
    <section
      aria-label="Маршрут"
      className="absolute bottom-0 left-1/2 z-20 max-h-[62dvh] w-full max-w-xl -translate-x-1/2 overflow-y-auto rounded-t-3xl bg-white p-4 text-gray-900 shadow-2xl md:bottom-4 md:rounded-2xl"
    >
      <div className="flex items-start gap-2">
        <h2 className="flex-1 text-base font-bold leading-snug">Маршрут: {to.name}</h2>
        <button type="button" aria-label="Закрыть маршрут" onClick={onClose} className="-m-2 p-3">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      {plan && profile ? (
        <div aria-live="polite">
          <p className="mt-1 flex items-center gap-2 text-sm">
            <img src={profile.icon} alt="" className="h-5 w-5" />
            {profile.label}
          </p>
          <p className="mt-2 text-2xl font-bold">
            {distance(plan.facts.meters)} <span className="text-base font-normal">около {plan.facts.minutes} мин</span>
          </p>
          <ul className="mt-2 flex flex-wrap gap-1.5 text-[13px]">
            {chips(profile, plan).map((c) => (
              <li key={c} className="rounded-lg bg-gray-100 px-2 py-1">
                {c}
              </li>
            ))}
          </ul>
          <h3 className="mt-3 text-sm font-bold">Почему эта дорога</h3>
          <p className="text-sm">{explain(profile, plan)}</p>
          {plan.usual && (
            <p className="mt-1 text-[13px] text-gray-700">Обычная дорога на карте — серый пунктир.</p>
          )}
          <ul className="mt-2 space-y-1 text-sm text-[#92400e]">
            {warnings(profile, plan).map((w) => (
              <li key={w}>{w}</li>
            ))}
            {missing.length > 0 && (
              <li>По отзывам в здании не нашли: {missing.map((f) => f.label.toLowerCase()).join(", ")}.</li>
            )}
            {warning && <li>{warning.title}.</li>}
          </ul>
          {profile.id === "wheelchair" && plan.facts.meters > FAR_WALK && (
            <p className="mt-2 text-sm">
              Идти далеко.{" "}
              <a href={TAXI} target="_blank" rel="noreferrer" className="font-semibold text-[#0f5fb5] underline">
                Заказать инвотакси
              </a>
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={blue} onClick={() => speak(plan)}>
              <Volume2 className="mr-1.5 inline h-4 w-4" aria-hidden />
              Прослушать
            </button>
            <button type="button" className={plain} onClick={reset}>
              Изменить
            </button>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer py-1 font-semibold">Дорога по шагам</summary>
            <ol className="mt-1 list-decimal space-y-1 pl-5">
              {plan.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </details>
          <p className="mt-2 text-[12px] text-gray-600">
            {plan.engine === "own"
              ? "Дорогу нашёл наш алгоритм A* по карте Алмалинского района."
              : `Сравнили дорог от Valhalla: ${plan.variants}.`}{" "}
            Данные © OpenStreetMap. Карта может ошибаться, смотрите по сторонам.
          </p>
        </div>
      ) : (
        <>
          <h3 className="mt-2 text-sm font-semibold">Для кого маршрут</h3>
          <div role="group" aria-label="Для кого маршрут" className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {PROFILES.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p.id === profileId}
                onClick={() => choose(p.id)}
                className={`flex min-h-12 items-center gap-2 rounded-xl border-2 px-2 py-1.5 text-left text-[13px] leading-tight ${
                  p.id === profileId ? "border-[#0f5fb5] bg-blue-50 font-semibold" : "border-gray-300 bg-white"
                }`}
              >
                <img src={p.icon} alt="" className="h-6 w-6 shrink-0" />
                {p.label}
              </button>
            ))}
          </div>
          {profile && <p className="mt-1.5 text-[13px] text-gray-700">{profile.cares}</p>}

          <h3 className="mt-3 text-sm font-semibold">Откуда</h3>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <button type="button" className={plain} onClick={locate}>
              <LocateFixed className="mr-1.5 inline h-4 w-4" aria-hidden />
              Где я сейчас
            </button>
            <button
              type="button"
              className={plain}
              onClick={() => {
                reset();
                onPicking(true);
              }}
            >
              <MapPin className="mr-1.5 inline h-4 w-4" aria-hidden />
              Выбрать на карте
            </button>
          </div>
          <p className="mt-1 text-[13px] text-gray-700">
            {start ? `Начало выбрано, по прямой ${distance(metersBetween(start, to))}.` : "Начало ещё не выбрано."}
          </p>

          {error && (
            <p role="alert" className="mt-2 text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button
            type="button"
            disabled={!profile || !start || busy}
            onClick={() => (warning ? setAsking(true) : build())}
            className={`${blue} mt-3 w-full disabled:bg-gray-300 disabled:text-gray-700`}
          >
            {busy ? "Ищем дорогу…" : "Построить маршрут"}
          </button>
        </>
      )}

      {asking && warning && (
        <Advice
          {...warning}
          similar={similar}
          onBuild={build}
          onOther={onOther}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}

function Advice({
  title,
  text,
  similar,
  onBuild,
  onOther,
  onClose,
}: {
  title: string;
  text: string;
  similar: () => { p: Goal; far: number }[];
  onBuild: () => void;
  onOther: (id: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [found, setFound] = useState<{ p: Goal; far: number }[] | null>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="advice-title"
      className="m-auto w-[92%] max-w-sm rounded-2xl bg-white p-5 text-gray-900 shadow-2xl backdrop:bg-black/50"
    >
      <h2 id="advice-title" className="text-lg font-bold leading-snug">
        {title}
      </h2>
      <p className="mt-2 text-sm">{text}</p>
      {found && (
        <div className="mt-3" aria-live="polite">
          {found.length ? (
            <>
              <p className="text-sm font-semibold">Здесь нужное есть:</p>
              <ul className="mt-1.5 space-y-1.5">
                {found.map(({ p, far }) => (
                  <li key={p.id}>
                    <button type="button" className={`${plain} w-full text-left`} onClick={() => onOther(p.id)}>
                      {p.name}
                      <span className="block font-normal text-gray-700">в {distance(far)} от выбранного</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm">Такого места в нашей базе пока нет.</p>
          )}
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2">
        <button type="button" className={blue} onClick={onBuild}>
          Всё равно построить
        </button>
        {!found && (
          <button type="button" className={plain} onClick={() => setFound(similar())}>
            Найти доступное место рядом
          </button>
        )}
        <button type="button" className={plain} onClick={() => dialog.current?.close()}>
          Отмена
        </button>
      </div>
    </dialog>
  );
}

const KEY = "invisioo_route_profile";
function remembered(): ProfileId | null {
  try {
    return profileOf(localStorage.getItem(KEY) ?? "")?.id ?? null;
  } catch {
    return null;
  }
}

function speak(plan: RoutePlan) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const text = `Маршрут построен. ${distance(plan.facts.meters)}, около ${plan.facts.minutes} минут. ${plan.steps.join(" ")}`;
  const say = new SpeechSynthesisUtterance(text.replace(/(\d) км/g, "$1 километра").replace(/(\d) м([\s,.])/g, "$1 метров$2"));
  say.lang = "ru-RU";
  window.speechSynthesis.speak(say);
}
