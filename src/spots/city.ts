// 首頁點圖用的平面座標：以 10 公尺為一單位，左上角是 FRAME 的西北角。
import { haversineKm } from "@/lib/geo";
import { RULES, type DistrictId } from "./config";
import type { Origin } from "./rank";
import type { Landmark, SpotLite } from "./types";

/** 點圖的範圍：放得下全部捷運站 */
export const FRAME = { west: 121.488, east: 121.624, south: 24.99, north: 25.142 };
const UNIT = 10;
const LAT = 111_195 / UNIT;
const LON = LAT * Math.cos((25.066 * Math.PI) / 180);
export const FRAME_W = Math.round((FRAME.east - FRAME.west) * LON);
export const FRAME_H = Math.round((FRAME.north - FRAME.south) * LAT);

export const toFrame = (p: Origin): [number, number] => [Math.round((p.lon - FRAME.west) * LON), Math.round((FRAME.north - p.lat) * LAT)];

/** 首頁的圈：走路幾分鐘內 */
export const RING_MINUTES = 10;
/** 估算 10 分鐘走得到的直線距離（公尺） */
export const RING_METERS = (RING_MINUTES * RULES.walkMetersPerMinute) / RULES.walkDetour;
export const RING_R = RING_METERS / UNIT;

export interface Around {
  seats: SpotLite[];
  rooms: SpotLite[];
}

/** 純會議室不算可以坐的地方；同一個地方可以又有座位又有會議室 */
const split = (spots: SpotLite[]): Around => ({ seats: spots.filter((s) => s.category !== "room"), rooms: spots.filter((s) => s.paid?.room) });

export const aroundStation = (spots: readonly SpotLite[], o: Origin): Around => split(spots.filter((s) => haversineKm(o.lat, o.lon, s.lat, s.lon) * 1000 <= RING_METERS));
export const inDistrict = (spots: readonly SpotLite[], id: DistrictId): Around => split(spots.filter((s) => s.district === id));

/** 離點圖上某一點最近的捷運站 */
export function nearestStation(landmarks: readonly Landmark[], x: number, y: number): Landmark | null {
  let best: Landmark | null = null;
  let far = Infinity;
  for (const m of landmarks) {
    const [mx, my] = toFrame(m);
    const d = (mx - x) ** 2 + (my - y) ** 2;
    if (d < far) [best, far] = [m, d];
  }
  return best;
}

export interface Label {
  station: Landmark;
  /** 名稱放在標記左邊（右邊會超出範圍時） */
  left: boolean;
  /** 只有大畫面放得下 */
  wide: boolean;
}

/** 站名太多會疊在一起：附近地點多的先放，放不下的不寫（滑過或選到時還是看得到） */
export function stationLabels(landmarks: readonly Landmark[], spots: readonly SpotLite[], name: (m: Landmark) => string): Label[] {
  const order = landmarks.map((m) => ({ m, n: aroundStation(spots, m).seats.length })).sort((a, b) => b.n - a.n || a.m.id.localeCompare(b.m.id));
  const boxes: [number, number, number, number][] = [];
  const out: Label[] = [];
  // 一個字佔多少單位：先用手機的比例排，再用電腦的比例補
  for (const [scale, wide] of [[7, false], [2.6, true]] as const) {
    for (const { m } of order) {
      if (out.some((l) => l.station === m)) continue;
      const text = name(m);
      const w = ([...text].reduce((a, c) => a + (c > "⺀" ? 13 : 7), 0) + 14) * scale;
      const [x, y] = toFrame(m);
      const left = x + w > FRAME_W * 1.2;
      const box: [number, number, number, number] = [left ? x - w : x - 6 * scale, y - 10 * scale, left ? x + 6 * scale : x + w, y + 10 * scale];
      if (box[0] < -FRAME_W * 0.2) continue; // 左右都放不下，手機上會被畫面切掉
      if (boxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
      boxes.push(box);
      out.push({ station: m, left, wide });
    }
  }
  return out;
}
