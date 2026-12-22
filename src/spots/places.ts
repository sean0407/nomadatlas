// 把 Overture 的地點與人工查證過的付費空間合成一份清單（data/places.json）。只在匯入指令裡使用。
import { DISTRICTS, isSpotId, type Category, type DistrictId } from "./config";
import { parseHours, type Hours } from "./hours";
import { dedupe, nearbyLandmarks, stationName, toLandmarks, toSpot, ALLOWED_LICENCES, type Excluded, type LandmarkRow, type OvertureFeature, type SpotRow } from "./overture";

export interface Operator {
  zh: string;
  en: string;
  /** 官方預訂頁 */
  url: string;
  /** 查證「可以按時段租、非會員也能用」的官方頁面與日期 */
  source: string;
  checked: string;
  room: boolean;
  seat: boolean;
  /** 官網寫明的最短租用時間與加時單位（分鐘）；沒寫就是 null */
  minMinutes: number | null;
  stepMinutes: number | null;
  /** online 線上預訂；contact 要用電話或 LINE 聯絡 */
  how: "online" | "contact";
}

export interface Space {
  id: string;
  operator: string;
  name: string;
  nameEn: string;
  address: string;
  district: DistrictId;
  room: boolean;
  seat: boolean;
  /** 官網寫明的可預訂時段 */
  hours: Hours | null;
}

export interface SpacesFile {
  operators: Record<string, Operator>;
  spaces: Space[];
  /** Overture 裡重複或位置錯誤的紀錄，不收 */
  skip: string[];
}

export interface Place extends Omit<SpotRow, "confidence" | "operatingStatus"> {
  nameEn?: string;
  /** 付費空間的業者代號（見 data/spaces.json） */
  operator?: string;
  room?: boolean;
  seat?: boolean;
  /** 業者官網寫明的可預訂時段 */
  bookable?: Hours;
}

export interface PlacesFile {
  release: string;
  downloadedAt: string;
  rawCount: number;
  excluded: Partial<Record<Excluded, number>>;
  licences: Record<string, number>;
  landmarks: LandmarkRow[];
  places: Place[];
}

/** 檢查人工清單的格式；有錯就停止匯入 */
export function checkSpaces(f: SpacesFile): void {
  const seen = new Set<string>();
  for (const s of f.spaces) {
    const op = f.operators[s.operator];
    if (!isSpotId(s.id) || seen.has(s.id)) throw new Error(`付費空間的 id 不對或重複：${s.id}`);
    seen.add(s.id);
    if (!op) throw new Error(`沒有這個業者：${s.operator}`);
    if (!DISTRICTS.some((d) => d.id === s.district)) throw new Error(`行政區不對：${s.name}`);
    if (!s.name || !s.nameEn || !s.address || (!s.room && !s.seat)) throw new Error(`付費空間資料不完整：${s.id}`);
    if (parseHours(s.hours) === undefined) throw new Error(`時段格式不對：${s.name}`);
  }
  for (const [id, o] of Object.entries(f.operators)) {
    if (!/^https?:\/\//.test(o.url) || !/^https?:\/\//.test(o.source) || !/^\d{4}-\d{2}-\d{2}$/.test(o.checked)) throw new Error(`業者資料要有預訂頁、來源與查證日期：${id}`);
  }
}

export async function preparePlaces(
  features: AsyncIterable<OvertureFeature> | Iterable<OvertureFeature>,
  spaces: SpacesFile,
  prefer: ReadonlySet<string> = new Set(),
): Promise<Omit<PlacesFile, "release" | "downloadedAt"> & { missing: string[] }> {
  checkSpaces(spaces);
  const curated = new Map(spaces.spaces.map((s) => [s.id, s]));
  const skip = new Set(spaces.skip);
  const excluded: Partial<Record<Excluded, number>> = {};
  const rows: SpotRow[] = [];
  const paid: Place[] = [];
  const stations: OvertureFeature[] = [];
  let rawCount = 0;
  for await (const f of features) {
    rawCount++;
    if (stationName(f)) stations.push(f);
    const s = curated.get(f.id);
    if (s) {
      paid.push(fromSpace(s, f));
      curated.delete(f.id);
      continue;
    }
    const r = skip.has(f.id) ? "duplicate" : toSpot(f);
    if (typeof r === "string") excluded[r] = (excluded[r] ?? 0) + 1;
    else rows.push(r);
  }
  const { kept, dropped } = dedupe(rows, prefer);
  if (dropped) excluded.duplicate = (excluded.duplicate ?? 0) + dropped;
  const places: Place[] = [...kept.map(({ id, name, category, district, address, lat, lon, sources }) => ({ id, name, category, district, address, lat, lon, sources })), ...paid].sort((a, b) => a.id.localeCompare(b.id));
  const licences: Record<string, number> = {};
  for (const p of places) for (const x of p.sources) licences[`${x.dataset}|${x.licence}`] = (licences[`${x.dataset}|${x.licence}`] ?? 0) + 1;
  const landmarks = nearbyLandmarks(toLandmarks(stations), places);
  for (const m of landmarks) for (const x of m.sources) licences[`${x.dataset}|${x.licence}`] ??= 0;
  return { places, landmarks, rawCount, excluded, licences, missing: [...curated.keys()] };
}

/** 名稱、地址與行政區以業者官網為準，位置用 Overture 的 */
function fromSpace(s: Space, f: OvertureFeature): Place {
  const [lon, lat] = f.geometry.coordinates;
  const sources = (f.properties.sources ?? []).map((x) => ({ dataset: x.dataset ?? "", licence: x.license ?? "" }));
  if (!sources.length || sources.some((x) => !x.dataset || !(ALLOWED_LICENCES as readonly string[]).includes(x.licence))) throw new Error(`付費空間的位置資料授權不明：${s.name}`);
  const category: Category = s.seat ? "coworking" : "room";
  return {
    id: s.id, name: s.name, nameEn: s.nameEn, category, district: s.district, address: s.address, lat, lon,
    sources: [...new Map(sources.map((x) => [`${x.dataset}|${x.licence}`, x])).values()],
    operator: s.operator, ...(s.room ? { room: true } : {}), ...(s.seat ? { seat: true } : {}), ...(s.hours ? { bookable: s.hours } : {}),
  };
}
