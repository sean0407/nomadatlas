// 送到瀏覽器的資料分兩份：
//   Base：地點清單，建置時產生的靜態檔。資料庫連不上也讀得到。
//   LivePayload：大家回報的內容，從 GET /api/spots 讀取。
import { CATEGORIES, DISTRICTS } from "./config";
import type { Hours } from "./hours";
import type { Operator, PlacesFile } from "./places";
import type { Facts } from "./trust";
import { NO_LIVE, type IssueReport, type Landmark, type Live, type SpotsData } from "./types";

export interface Base {
  release: string;
  /** [id, 店名, 類別序號, 行政區序號, 緯度, 經度]，近三千個所以用陣列 */
  s: [string, string, number, number, number, number][];
  /** 付費空間：[業者, 有會議室, 有座位, 可預訂時段, 英文名稱] */
  p: Record<string, [string, boolean, boolean, Hours | null, string]>;
  o: Record<string, Operator>;
  m: Landmark[];
}

export interface LivePayload {
  f: Record<string, Facts>;
  /** 營業時間、是不是在現場填的、填寫時間 */
  h: Record<string, [Hours, boolean, string]>;
  /** 有人介紹的地點 */
  i: string[];
  /** 有人在現場回報問題的地點 */
  q: Record<string, IssueReport[]>;
  /** 管理者隱藏的地點 */
  x: string[];
}

/** 地點頁用的地址與來源，依 id 第一個字元分成 16 個檔 */
export interface PlaceChunk {
  release: string;
  /** [店名, 地址, 來源, 英文名稱] */
  p: Record<string, [string, string | null, [string, string][], string?]>;
}

const round = (x: number) => Math.round(x * 1e5) / 1e5; // 約 1 公尺

export function buildBase(f: PlacesFile, operators: Record<string, Operator>): Base {
  return {
    release: f.release,
    s: f.places.map((s) => [s.id, s.name, CATEGORIES.indexOf(s.category), DISTRICTS.findIndex((x) => x.id === s.district), round(s.lat), round(s.lon)]),
    p: Object.fromEntries(f.places.filter((s) => s.operator).map((s) => [s.id, [s.operator!, !!s.room, !!s.seat, s.bookable ?? null, s.nameEn ?? s.name]])),
    o: operators,
    m: f.landmarks.map((m) => ({ id: m.id, zh: m.zh, en: m.en, lat: round(m.lat), lon: round(m.lon) })),
  };
}

export function buildChunks(f: PlacesFile): Record<string, PlaceChunk> {
  const out: Record<string, PlaceChunk> = Object.fromEntries([..."0123456789abcdef"].map((c) => [c, { release: f.release, p: {} }]));
  for (const s of f.places) out[s.id[0]!]!.p[s.id] = [s.name, s.address, s.sources.map((x) => [x.dataset, x.licence]), ...(s.nameEn ? [s.nameEn] as [string] : [] as unknown as [string])];
  return out;
}

export interface LiveRow extends Live {
  id: string;
}

export function packLive(rows: LiveRow[], hidden: string[]): LivePayload {
  const out: LivePayload = { f: {}, h: {}, i: [], q: {}, x: hidden };
  for (const r of rows) {
    if (Object.keys(r.facts).length) out.f[r.id] = r.facts;
    if (r.hours && r.hoursFrom) out.h[r.id] = [r.hours, r.hoursFrom.onSite, r.hoursFrom.at];
    if (r.introduced) out.i.push(r.id);
    if (r.issues.length) out.q[r.id] = r.issues;
  }
  return out;
}

/** live 是 null 代表回報的內容暫時讀不到，只用地點清單 */
export function unpack(b: Base, live: LivePayload | null): SpotsData {
  const introduced = new Set(live?.i);
  const hidden = new Set(live?.x);
  return {
    operators: b.o,
    landmarks: b.m,
    spots: b.s.filter(([id]) => !hidden.has(id)).map(([id, name, c, d, lat, lon]) => {
      const p = b.p[id];
      const h = live?.h[id];
      return {
        ...NO_LIVE,
        id, name, category: CATEGORIES[c]!, district: DISTRICTS[d]!.id, lat, lon,
        ...(p ? { nameEn: p[4] } : {}),
        paid: p ? { operator: p[0], room: p[1], seat: p[2], hours: p[3] } : null,
        facts: live?.f[id] ?? {},
        hours: h?.[0] ?? null,
        hoursFrom: h ? { onSite: h[1], at: h[2] } : null,
        introduced: introduced.has(id),
        issues: live?.q[id] ?? [],
      };
    }),
  };
}
