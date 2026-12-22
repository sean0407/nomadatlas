// 推薦排序。在瀏覽器裡計算，所以找地方時使用者的位置不會送到伺服器。
import { haversineKm } from "@/lib/geo";
import { RULES, type Question, type Stay } from "./config";
import { openState, type OpenState } from "./hours";
import type { Fact } from "./trust";
import type { SpotLite } from "./types";

export interface Origin {
  lat: number;
  lon: number;
}

export interface Pick {
  spot: SpotLite;
  meters: number;
  walkMinutes: number;
  open: OpenState;
  /** 已知會在待滿之前打烊 */
  closesEarly: boolean;
  /** 名次分段：0 起是搜尋範圍，由近到遠；超過範圍數的是已知不適合（沒營業、不符合條件、有人回報問題） */
  tier: number;
  /** 條件符合程度，小的在前 */
  score: number;
}

/** 至少兩個不同的人在現場回報同一個問題 */
export const isFlagged = (s: SpotLite) => s.issues.some((i) => i.n >= RULES.issueDemote);

/** 步行時間估算（分鐘，至少 1） */
export function walkMinutes(meters: number): number {
  return Math.max(1, Math.round((meters * RULES.walkDetour) / RULES.walkMetersPerMinute));
}

/** 單一條件的名次：小的在前。已確認符合 0、有人提到 1、資料較舊 2、沒人確認或說法不一 3；不符合 10 起 */
export function needScore(f: Fact | undefined): number {
  if (!f || f.answer === null) return 3;
  const base = f.status === "confirmed" ? 0 : f.status === "mentioned" ? 1 : 2;
  return f.answer ? base : 12 - base;
}

/** 使用者選的條件，加上待很久時自動加入的「可以久坐」 */
export function effectiveNeeds(needs: readonly Question[], stay: Stay): Question[] {
  return stay >= RULES.longStayMinutes && !needs.includes("long_stay") ? [...needs, "long_stay"] : [...needs];
}

export function rankSpots(spots: readonly SpotLite[], origin: Origin, needs: readonly Question[], stay: Stay, now: Date): Pick[] {
  const want = effectiveNeeds(needs, stay);
  const all = spots.map((spot) => {
    const meters = haversineKm(origin.lat, origin.lon, spot.lat, spot.lon) * 1000;
    const open = openState(spot.hours, now);
    const closesEarly = open.state === "open" && open.minutesLeft < stay;
    const score = want.length ? want.reduce((s, q) => s + needScore(spot.facts[q]), 0) : spot.introduced ? 0 : 1;
    const latest = Math.max(0, ...want.map((q) => (spot.facts[q] ? Date.parse(spot.facts[q]!.last) : 0)));
    const mismatch = want.some((q) => spot.facts[q]?.answer === false);
    return { spot, meters, open, closesEarly, latest, score, mismatch, shut: open.state === "closed" ? 2 : closesEarly ? 1 : 0, walkMinutes: walkMinutes(meters) };
  });
  // 規格「排序規則」：條件符合程度優先，同級才比距離與新舊。搜尋範圍只用來避免推薦走不到的地方。
  // 已知現在沒開、或有人說不符合條件的，一律排在最後
  const ring = (x: { spot: SpotLite; meters: number; shut: number; mismatch: boolean }) => {
    if (x.shut === 2 || x.mismatch || isFlagged(x.spot)) return RULES.searchRadii.length + 1;
    const i = RULES.searchRadii.findIndex((r) => x.meters <= r);
    return i < 0 ? RULES.searchRadii.length : i;
  };
  const bucket = (m: number) => Math.floor(m / RULES.distanceBucketMeters);
  return all
    .map((x) => ({ ...x, tier: ring(x) }))
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        a.shut - b.shut ||
        a.score - b.score ||
        bucket(a.meters) - bucket(b.meters) ||
        b.latest - a.latest ||
        a.meters - b.meters ||
        a.spot.id.localeCompare(b.spot.id),
    )
    .map(({ spot, meters, open, closesEarly, walkMinutes, tier, score }) => ({ spot, meters, open, closesEarly, walkMinutes, tier, score }));
}
