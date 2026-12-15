import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { RegistryItem } from "@/lib/registry";

// Объекты городского реестра рядом с точкой. Файл готовит eda/registry_places.py.
type Row = [
  name: string,
  address: string,
  key: string,
  lat: number | null,
  lng: number | null,
  levels: string,
];

const SAME_SPOT = 20; // метров: то же здание, даже если адрес записан иначе
const SAME_ADDRESS = 1500; // координаты в реестре бывают сдвинуты на сотни метров; дальше — уже другая улица с тем же именем
const MAX_ITEMS = 12;

let rows: Promise<Row[]> | null = null;
const load = () =>
  (rows ??= readFile(join(process.cwd(), "data/registry.json"), "utf8").then(
    (text) => JSON.parse(text) as Row[],
    (e) => {
      rows = null;
      throw e;
    }
  ));

const NOT_STREET =
  /(?<![\p{L}\d])(улица|ул|проспект|пр-т|просп|пр|микрорайон|мкрн|мкр|м-н|шоссе|переулок|пер|бульвар|б-р|тракт|площадь|пл|трасса|көшесі|даңғылы|ықшамаудан|ықшам ауданы)(?![\p{L}\d])\.?/gu;

// Дом в конце строки: «ул. Тимирязева 42 к3»
const NO_COMMA = /^(.*?\S)\s+(\d\S*(?:\s*(?:к|корпус|корп\.?)\s*\d+)?)\s*$/;

// «проспект Абая, 10» и «пр. Абая, 10» — один адрес. То же делает address_key в eda/registry_places.py
export function addressKey(address: string): string {
  const text = address
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/\([^)]*\)/g, "")
    .replace(/[«»"“”]/g, "");
  const parts = (text.includes(",") ? text : text.replace(NO_COMMA, "$1,$2"))
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return "";
  const house = parts
    .at(-1)!
    .replace(/\s+/g, "")
    .replace(/^(дом|д\.?)/, "")
    .replace(/(корпус|корп\.?|к)(?=\d)/g, "к");
  if (!/^\d/.test(house)) return "";
  const words = (parts.at(-2)!.replace(NOT_STREET, "").match(/[a-zа-яәіңғүұқөһ]+|\d+/g) ?? [])
    .filter((w) => w !== "й" && w !== "я")
    .sort();
  return words.length ? `${words.join(" ")}|${house}` : "";
}

const KM = 111_200;
const meters = (lat: number, lng: number, r: Row) =>
  r[3] === null || r[4] === null
    ? null
    : Math.hypot((r[3] - lat) * KM, (r[4] - lng) * KM * Math.cos((lat * Math.PI) / 180));

export async function registryAt(
  lat: number,
  lng: number,
  address: string
): Promise<RegistryItem[]> {
  const key = addressKey(address);
  const found = new Map<string, { item: RegistryItem; far: number }>();
  for (const r of await load()) {
    const far = meters(lat, lng, r);
    const sameAddress = key !== "" && r[2] === key && (far === null || far <= SAME_ADDRESS);
    if (!sameAddress && (far === null || far > SAME_SPOT)) continue;
    const item = { name: r[0], address: r[1], levels: r[5] };
    const same = item.name.toLowerCase().replace(/[^\p{L}\d]/gu, "");
    // Повторы в реестре: оставляем запись с оценкой
    if (!found.get(same)?.item.levels) found.set(same, { item, far: sameAddress ? 0 : far! });
  }
  return [...found.values()]
    .sort((a, b) => a.far - b.far || a.item.name.localeCompare(b.item.name, "ru"))
    .slice(0, MAX_ITEMS)
    .map((f) => f.item);
}
