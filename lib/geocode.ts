import "server-only";

// Название и адрес места по координатам. Человек их не вводит, чтобы все писали об одном и том же.
export type PlaceName = {
  name: string; // «MEGA Alma-Ata», а если у здания нет имени — адрес или улица
  address: string;
  source: "2gis" | "osm";
};

const MONTH = 60 * 60 * 24 * 30;

async function getJson(url: string, headers?: HeadersInit) {
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(6000),
    next: { revalidate: MONTH },
  });
  if (!res.ok) throw new Error(`geocode ${res.status}`);
  return res.json();
}

export async function placeName(lat: number, lng: number): Promise<PlaceName | null> {
  const key = process.env.DGIS_API_KEY;
  if (key) {
    try {
      const found = await from2gis(lat, lng, key);
      if (found) return found;
    } catch (e) {
      console.error("2ГИС:", e);
    }
  }
  try {
    return await fromOsm(lat, lng);
  } catch (e) {
    console.error("OpenStreetMap:", e);
    return null;
  }
}

// https://docs.2gis.com/ru/api/search/geocoder/overview
type DgisItem = {
  type?: string;
  name?: string;
  building_name?: string;
  address_name?: string;
};

async function from2gis(lat: number, lng: number, key: string): Promise<PlaceName | null> {
  const q = new URLSearchParams({
    lat: String(lat),
    lon: String(lng),
    fields: "items.address",
    key,
  });
  const data = await getJson(`https://catalog.api.2gis.com/3.0/items/geocode?${q}`);
  if (data.meta?.code !== 200) throw new Error(`код ${data.meta?.code}`);
  const items: DgisItem[] = data.result?.items ?? [];

  const building = items.find((i) => i.type === "building");
  if (building) {
    const address = building.address_name ?? building.name ?? "";
    const name = building.building_name || address;
    return name ? { name, address, source: "2gis" } : null;
  }
  const street = items.find((i) => i.type === "street" || i.type === "attraction");
  return street?.name ? { name: street.name, address: "", source: "2gis" } : null;
}

type OsmItem = {
  osm_type?: string;
  name?: string;
  category?: string;
  type?: string;
  boundingbox?: string[]; // юг, север, запад, восток
  address?: { road?: string; house_number?: string };
};

const OSM = "https://nominatim.openstreetmap.org";
const OSM_HEADERS = {
  "User-Agent": "INvisioo accessibility map (https://invisioo-d5zl.vercel.app)",
};

async function fromOsm(lat: number, lng: number): Promise<PlaceName | null> {
  const base = { format: "jsonv2", "accept-language": "ru" };
  const here: OsmItem = await getJson(
    `${OSM}/reverse?${new URLSearchParams({
      ...base,
      lat: String(lat),
      lon: String(lng),
      zoom: "18",
      layer: "address",
    })}`,
    OSM_HEADERS
  );
  const { road, house_number } = here.address ?? {};
  const address = road ? [road, house_number].filter(Boolean).join(", ") : "";
  if (!house_number) return road ? { name: road, address: "", source: "osm" } : null;

  // Контур с именем — это само здание. Точка с именем — только магазин внутри него.
  if (here.name && here.osm_type !== "node") return { name: here.name, address, source: "osm" };

  // Попали в магазин внутри торгового центра? Ищем ТРЦ, который накрывает эту точку.
  const d = 0.002;
  const malls: OsmItem[] = await getJson(
    `${OSM}/search?${new URLSearchParams({
      ...base,
      q: "mall",
      viewbox: [lng - d, lat + d, lng + d, lat - d].join(","),
      bounded: "1",
      limit: "5",
    })}`,
    OSM_HEADERS
  );
  const mall = malls.find((m) => {
    const [s, n, w, e] = (m.boundingbox ?? []).map(Number);
    return m.name && m.type === "mall" && s <= lat && lat <= n && w <= lng && lng <= e;
  });
  const name = mall?.name || address;
  return name ? { name, address, source: "osm" } : null;
}
