// 把 Overture Maps 的 places 轉成可以推薦的地點。寧可少收，不要推薦錯的地方；
// 每一筆排除都有原因並計數。電話、Email、社群帳號一律不讀進來。
import { DISTRICTS, isSpotId, type Category, type DistrictId } from "./config";
import { STATIONS } from "./stations";

const STATIONS_LONGEST_FIRST = [...STATIONS].sort((a, b) => b.zh.length - a.zh.length);

export const OVERTURE_CLI = "overturemaps";
/** 只收這些授權（都允許商用再發布）；任何一個來源不在清單裡，整筆不收 */
export const ALLOWED_LICENCES = ["CDLA-Permissive-2.0", "Apache-2.0", "CC0-1.0"] as const;
export const MIN_CONFIDENCE = 0.7;
/** 同名而且這麼近就當成重複（公尺） */
const DUPLICATE_METERS = 80;

export interface OvertureFeature {
  id: string;
  geometry: { type: string; coordinates: [number, number] };
  properties: {
    confidence?: number | null;
    operating_status?: string | null;
    names?: { primary?: string | null; common?: Record<string, string> | null } | null;
    taxonomy?: { primary?: string | null } | null;
    addresses?: { freeform?: string | null; locality?: string | null; postcode?: string | null; region?: string | null; country?: string | null }[] | null;
    sources?: { dataset?: string | null; license?: string | null }[] | null;
  };
}

export interface SpotRow {
  id: string;
  name: string;
  category: Category;
  district: DistrictId;
  address: string | null;
  lat: number;
  lon: number;
  confidence: number;
  operatingStatus: string | null;
  sources: { dataset: string; licence: string }[];
}

export type Excluded =
  | "category" | "bad_data" | "licence" | "closed" | "low_confidence" | "not_taipei" | "unclear_kind" | "not_public" | "takeaway" | "business" | "duplicate";

const CATEGORY: Record<string, Category> = { coffee_shop: "cafe", cafe: "cafe", library: "library", coworking_space: "coworking" };

const COFFEE = /咖啡|珈琲|珈啡|coffee|caf[eéè]|espresso|星巴克|starbucks|路易莎|路易・?莎|louisa|85度c|丹堤|伯朗|barista/i;
const TAKEAWAY = /迷客夏|珍煮丹|coco都可|50嵐|清心|茶湯會|可不可|大苑子|歇腳亭|得正|麻古|鶴茶樓|一沐日|萬波|手搖|milk\s?shop|外帶|便利商店|7-?eleven|全家|萊爾富|自動販賣|餐車|行動咖啡|咖啡車/i;
const BUSINESS = /有限公司|企業|批發|貿易|代理商|協會|學會|基金會|教室|學院|補習|設備|器材|咖啡機|咖啡豆專賣|烘焙廠|烘豆|工廠|辦公室專用|酒窖|coffee machine|roasting (?:plant|factory)/i;
const LIBRARY = /圖書館|閱覽室|library/i;
const LIBRARY_NOT_PUBLIC = /國小|國中|高中|女中|建中|家商|高職|小學|中學|學校|大學|大暨|交大|東吳|學院|研究所|nccu|university|college|school|institute|academia|醫院|捐血|立法院|借還書|智慧圖書館|無人服務|數位圖書館|親子|佛|神學|車行|書會|department|network|test$/i;
const COWORKING = /共同工作|共享(?:辦公|空間|工作)|共用辦公|共想空間|共創|cowork|co-work|workspace|商務中心|executive cent|^spaces|the hive|share lounge|wework|regus|just\s?co|working ler/i;

const TAIPEI_LOCALITY = /^(?:台北市?|臺北市?|taipei(?: city)?)$/i;

function districtOf(p: OvertureFeature["properties"]): DistrictId | null {
  const a = p.addresses?.[0];
  if (!a || (a.country && a.country !== "TW")) return null;
  const text = `${a.locality ?? ""} ${a.freeform ?? ""}`;
  if (/新北|new taipei/i.test(text) || (a.region && a.region !== "TW-TPE")) return null;
  const byName = DISTRICTS.find((d) => text.includes(d.zh) || new RegExp(`\\b${d.en.replace("’", "['’]?")}\\s+Dist`, "i").test(text));
  if (byName) return byName.id;
  // 郵遞區號只有在 3 碼、5 碼或 6 碼時可信
  const zip = /^\d{3}(?:\d{2,3})?$/.test(a.postcode ?? "") ? a.postcode!.slice(0, 3) : "";
  const byZip = DISTRICTS.find((d) => d.postcode === zip);
  if (!byZip) return null;
  return a.region === "TW-TPE" || TAIPEI_LOCALITY.test(a.locality ?? "") || !a.locality ? byZip.id : null;
}

function cleanName(s: string): string {
  return s.normalize("NFC").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, " ").replace(/\s+/g, " ").trim();
}

function kindProblem(category: Category, name: string): Excluded | null {
  if (BUSINESS.test(name)) return "business";
  if (category === "library") return !LIBRARY.test(name) ? "unclear_kind" : LIBRARY_NOT_PUBLIC.test(name) ? "not_public" : null;
  if (category === "coworking") return COWORKING.test(name) ? null : "unclear_kind";
  if (TAKEAWAY.test(name)) return "takeaway";
  return COFFEE.test(name) ? null : "unclear_kind";
}

export function toSpot(f: OvertureFeature): SpotRow | Excluded {
  const p = f.properties;
  const category = CATEGORY[p?.taxonomy?.primary ?? ""];
  if (!category) return "category";
  const [lon, lat] = f.geometry?.coordinates ?? [];
  const name = cleanName(p.names?.primary ?? "");
  if (!isSpotId(f.id) || !Number.isFinite(lat) || !Number.isFinite(lon) || !name || name.length > 200) return "bad_data";
  const sources = (p.sources ?? []).map((s) => ({ dataset: s.dataset ?? "", licence: s.license ?? "" }));
  if (!sources.length || sources.some((s) => !s.dataset || !(ALLOWED_LICENCES as readonly string[]).includes(s.licence))) return "licence";
  if (p.operating_status && p.operating_status !== "open") return "closed";
  if (!(typeof p.confidence === "number" && p.confidence >= MIN_CONFIDENCE)) return "low_confidence";
  const district = districtOf(p);
  if (!district) return "not_taipei";
  const problem = kindProblem(category, name);
  if (problem) return problem;
  const uniq = [...new Map(sources.map((s) => [`${s.dataset}|${s.licence}`, s])).values()];
  return {
    id: f.id, name, category, district, address: cleanName(p.addresses?.[0]?.freeform ?? "") || null,
    lat: lat!, lon: lon!, confidence: p.confidence, operatingStatus: p.operating_status ?? null, sources: uniq,
  };
}

function metersBetween(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const k = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((a.lat - b.lat) * 111_195, (a.lon - b.lon) * 111_195 * k);
}

const nameKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\-–—|｜・·.,()（）'’&]/g, "");

/** 去掉重複：名稱相同或互相包含而且很近，留資料庫已有的，其次留可信度高的 */
export function dedupe(rows: SpotRow[], prefer: ReadonlySet<string> = new Set()): { kept: SpotRow[]; dropped: number } {
  const kept: { row: SpotRow; key: string }[] = [];
  const sorted = [...rows].sort((a, b) => Number(prefer.has(b.id)) - Number(prefer.has(a.id)) || b.confidence - a.confidence || a.id.localeCompare(b.id));
  for (const row of sorted) {
    const key = nameKey(row.name);
    const dup = kept.some((k) => k.row.category === row.category && (k.key === key || (Math.min(k.key.length, key.length) >= 3 && (k.key.includes(key) || key.includes(k.key)))) && metersBetween(k.row, row) <= DUPLICATE_METERS);
    if (!dup) kept.push({ row, key });
  }
  return { kept: kept.map((k) => k.row), dropped: rows.length - kept.length };
}

export interface LandmarkRow {
  id: string;
  zh: string;
  en: string;
  lat: number;
  lon: number;
  /** 算出位置的那幾筆資料，各自的原始來源與授權 */
  sources: { dataset: string; licence: string }[];
}

/** 從地點名稱認出捷運站（車站本身，或名稱寫了「捷運某某站」的出口、公車站、店家）；認不出來回傳 null */
export function stationName(f: OvertureFeature): (typeof STATIONS)[number] | null {
  const name = cleanName(f.properties?.names?.primary ?? "").replace(/臺/g, "台");
  if (!/捷運|mrt/i.test(name) || /機場捷運|airport mrt/i.test(name)) return null;
  // 先比長的站名，「中山」才不會吃到「中山國小」
  return STATIONS_LONGEST_FIRST.find((st) => STATION_PATTERNS.get(st.id)!.some((re) => re.test(name))) ?? null;
}

const STATION_PATTERNS = new Map(
  STATIONS.map(({ id, zh, en }) => {
    const alias = zh === "市政府" ? "(?:市政府|市府)" : zh === "台北小巨蛋" ? "(?:台北)?小巨蛋" : zh;
    return [id, [
      // 站名要緊接在「捷運」後面，或緊接在「捷運站」前面
      new RegExp(`捷運\\s?${alias}(?:站|公車站|門市|店|$|[\\s(（])`),
      new RegExp(`(?:^|[\\s(（])${alias}(?:捷運站|站\\s*MRT)`),
      new RegExp(`(?:^|MRT )${en.replace(/\./g, "\\.")}(?: MRT)? Station`, "i"),
    ]];
  }),
);

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

/** 同一站的多筆資料取中位數。至少兩筆互相靠近、而且佔多數才採用：Overture 裡有單筆標錯位置的車站 */
export function toLandmarks(features: Iterable<OvertureFeature>): LandmarkRow[] {
  const by = new Map<string, { lat: number; lon: number; sources: LandmarkRow["sources"] }[]>();
  for (const f of features) {
    const st = stationName(f);
    if (!st || (f.properties.confidence ?? 0) < MIN_CONFIDENCE) continue;
    const sources = f.properties.sources ?? [];
    if (!sources.length || sources.some((s) => !s.dataset || !(ALLOWED_LICENCES as readonly string[]).includes(s.license ?? ""))) continue;
    const [lon, lat] = f.geometry.coordinates;
    by.set(st.id, [...(by.get(st.id) ?? []), { lat, lon, sources: sources.map((s) => ({ dataset: s.dataset!, licence: s.license! })) }]);
  }
  const mid = (xs: { lat: number; lon: number }[]) => ({ lat: median(xs.map((x) => x.lat)), lon: median(xs.map((x) => x.lon)) });
  return STATIONS.flatMap(({ id, zh, en }) => {
    const all = by.get(id) ?? [];
    if (!all.length) return [];
    const near = all.filter((x) => metersBetween(x, mid(all)) <= 400);
    return near.length >= 2 && near.length * 2 > all.length ? [{ id, zh, en, ...mid(near), sources: [...new Map(near.flatMap((x) => x.sources).map((s) => [`${s.dataset}|${s.licence}`, s])).values()] }] : [];
  });
}

/** 只留附近真的有地點的車站 */
export function nearbyLandmarks(marks: LandmarkRow[], spots: Pick<SpotRow, "lat" | "lon">[], meters = 800): LandmarkRow[] {
  return marks.filter((m) => spots.some((s) => metersBetween(m, s) <= meters));
}
