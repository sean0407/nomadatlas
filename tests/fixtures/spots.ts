// 虛構的地點與業者（店名、地址、回報都不是真的），只放測試資料庫。
import type { OvertureFeature } from "@/spots/overture";
import type { Operator, Space, SpacesFile } from "@/spots/places";

export const HERE = { lat: 25.0418, lon: 121.5436 };
export const spotId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** 距離 HERE 往北 north 公尺、往東 east 公尺 */
export const away = (north: number, east: number) => ({ lat: HERE.lat + north / 111_195, lon: HERE.lon + east / (111_195 * Math.cos((HERE.lat * Math.PI) / 180)) });

export function fakeFeature(n: number, name: string, north: number, east: number, over: Partial<OvertureFeature["properties"]> = {}): OvertureFeature {
  const p = away(north, east);
  return {
    id: spotId(n),
    geometry: { type: "Point", coordinates: [p.lon, p.lat] },
    properties: {
      confidence: 0.9, names: { primary: name }, taxonomy: { primary: "coffee_shop" },
      addresses: [{ freeform: `大安區虛構路 ${n} 號`, locality: "台北市", postcode: "106", country: "TW" }],
      sources: [{ dataset: "meta", license: "CDLA-Permissive-2.0" }, { dataset: "Foursquare", license: "Apache-2.0" }],
      ...over,
    },
  };
}

export const fakeStation = (n: number, name: string, north: number, east: number) => fakeFeature(n, name, north, east, { taxonomy: { primary: "metro_station" } });

const operator = (zh: string, en: string, over: Partial<Operator> = {}): Operator => ({
  zh, en, url: "https://example.com/book", source: "https://example.com/faq", checked: "2026-12-20", room: true, seat: false, minMinutes: null, stepMinutes: null, how: "online", ...over,
});

/** 代號沿用正式資料的（使用次數只收這些代號），名稱是虛構的 */
export const OPERATORS: Record<string, Operator> = {
  happ: operator("虛構小屋", "Fictional Huts", { minMinutes: 60, stepMinutes: 30 }),
  justco: operator("虛構共享空間", "Fictional Cowork", { seat: true, how: "contact" }),
};

export const fakeSpace = (n: number, operatorId: string, name: string, nameEn: string, over: Partial<Space> = {}): Space => ({
  id: spotId(n), operator: operatorId, name, nameEn, address: `大安區虛構路 ${n} 號 3 樓`, district: "daan", room: true, seat: false, hours: null, ...over,
});

export const fakeSpaces = (spaces: Space[]): SpacesFile => ({ operators: OPERATORS, spaces, skip: [] });
