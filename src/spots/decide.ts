// 直接給決定：把「不用預訂的座位」和「可以租的會議室」放在一起，排出一串選擇，每頁 3 個。
// 和排序一樣在瀏覽器裡計算，使用者的位置與會議時間都不會送到伺服器。
import { haversineKm } from "@/lib/geo";
import { RULES, type Mode, type Question, type Stay } from "./config";
import { openState, staysOpen, taipeiNow } from "./hours";
import { isFlagged, rankSpots, walkMinutes, type Origin, type Pick } from "./rank";
import type { SpotLite } from "./types";

export type Option =
  /** 坐下來工作 */
  | { kind: "work"; pick: Pick }
  /** 工作與會議都在這裡 */
  | { kind: "one"; pick: Pick }
  /** 先在 pick 工作，再走去 room 開會 */
  | { kind: "split"; pick: Pick; room: Pick; between: number; leave: string | null }
  /** 整段時間都租會議室（room），或只要開會（meet）。rank：最近的、另一家業者的備案、其他 */
  | { kind: "room" | "meet"; pick: Pick; rank: "nearest" | "other" | "more" }
  /** 只要開會：有人說可以開視訊的地方 */
  | { kind: "calls"; pick: Pick };

export interface Decision {
  options: Option[];
  /** 附近有沒有人說可以開視訊的地方 */
  hasCalls: boolean;
  /** 附近有沒有查證過、那個時間可以訂的會議室 */
  hasRooms: boolean;
  /** 附近有會議室，但官網寫明那個時間都不能訂 */
  roomsClosed: boolean;
}

export interface Ask {
  mode: Mode;
  needs: readonly Question[];
  stay: Stay;
  /** 開會時間（台北時間，HH:MM） */
  at: string | null;
}

const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const parseAt = (s: string | null): string | null => (s && TIME.test(s) ? s : null);
const DAY = 1440;
/** 比現在早的時間，最多算到多久以後的明天凌晨；更久就代表使用者填的是今天已經過去的時間 */
const OVERNIGHT = 12 * 60;

/** 離開會還有幾分鐘。今天稍後一律算今天；今天已經過了回傳 "past" */
export function minutesUntil(at: string, now: Date): number | "past" {
  const diff = Number(at.slice(0, 2)) * 60 + Number(at.slice(3)) - taipeiNow(now).min;
  if (diff >= 0) return diff;
  return diff + DAY > OVERNIGHT ? "past" : diff + DAY;
}

/** 最晚幾點要離開工作的地方 */
export function leaveAt(at: string, walk: number): string {
  const m = (Number(at.slice(0, 2)) * 60 + Number(at.slice(3)) - walk - RULES.meetingBufferMinutes + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

export const metersBetween = (a: Origin, b: Origin) => haversineKm(a.lat, a.lon, b.lat, b.lon) * 1000;

/** 有人說可以開視訊，而且沒有過期、沒有說法不一 */
export const okForCalls = (s: SpotLite) => {
  const f = s.facts.calls;
  return !!f && f.answer === true && (f.status === "confirmed" || f.status === "mentioned");
};

/** 可以租的會議室，由近到遠。知道開會時間時，官網寫明那個時間不能訂的不列；不知道時間時，現在不能訂的排後面 */
export function rankRooms(spots: readonly SpotLite[], origin: Origin, now: Date, meeting: Date | null): Pick[] {
  const max = RULES.searchRadii.at(-1)!;
  return spots
    .filter((s) => s.paid?.room)
    .map((spot): Pick => {
      const meters = metersBetween(origin, spot);
      return { spot, meters, walkMinutes: walkMinutes(meters), open: openState(spot.paid!.hours, meeting ?? now), closesEarly: false, tier: 0, score: 0 };
    })
    .filter((p) => p.meters <= max && !(meeting && p.open.state === "closed"))
    .sort((a, b) => Number(isFlagged(a.spot)) - Number(isFlagged(b.spot)) || Number(a.open.state === "closed") - Number(b.open.state === "closed") || a.meters - b.meters || a.spot.id.localeCompare(b.spot.id));
}

/** 最近的一間放第一，第二間換一家業者（第一間客滿時才有用），其餘照距離 */
function alternate(rooms: Pick[]): Pick[] {
  const i = rooms.findIndex((r) => r.spot.paid!.operator !== rooms[0]?.spot.paid!.operator);
  return i > 1 ? [rooms[0]!, rooms[i]!, ...rooms.filter((_, k) => k !== 0 && k !== i)] : rooms;
}

function splits(work: Pick[], allRooms: Pick[], ask: Ask, untilMeeting: number | null, fromOrigin: boolean, now: Date): Option[] {
  const rooms = allRooms.filter((r) => r.open.state !== "closed");
  if (!rooms.length) return [];
  /** 配上最近的會議室；太遠、時間不夠或等不到出發就打烊時回傳 null */
  const pair = (pick: Pick) => {
    if (pick.open.state === "closed") return null;
    let room = rooms[0]!, between = Infinity;
    for (const r of rooms) {
      const m = metersBetween(pick.spot, r.spot);
      if (m < between) [room, between] = [r, m];
    }
    if (between > RULES.splitMaxMeters) return null;
    const walk = walkMinutes(between);
    if (untilMeeting !== null) {
      const leave = untilMeeting - walk - RULES.meetingBufferMinutes;
      if (leave - (fromOrigin ? pick.walkMinutes : 0) < RULES.splitMinMinutes || staysOpen(pick.spot.hours, now, leave) === false) return null;
    }
    return { total: (fromOrigin ? pick.meters : 0) + between, option: { kind: "split" as const, pick, room, between, leave: ask.at ? leaveAt(ask.at, walk) : null } };
  };
  // 知道開會時間時只要待到出發，不管使用者選的停留時間會不會待滿
  const order = untilMeeting === null ? work : work.map((p) => ({ ...p, closesEarly: false })).sort((a, b) => a.tier - b.tier || a.score - b.score);
  // 條件一樣符合的地方裡，挑總共走最少路的；條件比較差的不會因為離會議室近就插到前面
  const pool: NonNullable<ReturnType<typeof pair>>[] = [];
  for (const p of order) {
    const best = pool[0]?.option.pick;
    if (pool.length === 40 || (best && (p.tier !== best.tier || p.score !== best.score || p.closesEarly !== best.closesEarly))) break;
    const x = pair(p);
    if (x) pool.push(x);
  }
  return pool
    .sort((a, b) => a.total - b.total || a.option.pick.spot.id.localeCompare(b.option.pick.spot.id))
    .slice(0, 8)
    .map((x) => x.option);
}

/**
 * places：可以工作的地點（選了行政區時只有那一區）；all：全部地點，會議室從這裡找。
 * fromOrigin：出發點是真的位置，不是行政區的中間。
 */
export function decide(p: { places: readonly SpotLite[]; all: readonly SpotLite[]; origin: Origin; ask: Ask; now: Date; fromOrigin: boolean }): Decision {
  const { ask, origin, now } = p;
  // 純會議室不能拿來「坐下來工作」
  const seats = p.places.filter((s) => s.category !== "room");
  if (ask.mode === "work") {
    return { options: rankSpots(seats, origin, ask.needs, ask.stay, now).map((pick) => ({ kind: "work", pick })), hasCalls: true, hasRooms: true, roomsClosed: false };
  }
  const until = ask.at ? minutesUntil(ask.at, now) : null;
  const known = typeof until === "number" ? until : null;
  const at = known === null ? null : ask.at;
  const meeting = known === null ? null : new Date(now.getTime() + known * 60_000);
  const rooms = alternate(rankRooms(p.all, origin, now, meeting));
  const needs = ask.needs.filter((q) => q !== "calls");
  const max = RULES.searchRadii.length;
  // 開會那時要有營業。只要開會時人是那時才去，所以整個用開會時間判斷；邊工作邊等的，從現在到那時都要開著
  const callable = seats.filter((s) => okForCalls(s) && !(meeting && openState(s.hours, meeting).state === "closed") && !(ask.mode === "mix" && known !== null && staysOpen(s.hours, now, known) === false));
  const calls = (ask.mode === "mix" ? rankSpots(callable, origin, ["calls", ...needs], ask.stay, now) : rankSpots(callable, origin, ["calls"], 60, meeting ?? now)).filter((x) => x.tier < max);
  const found = { hasCalls: calls.length > 0, hasRooms: rooms.length > 0, roomsClosed: !rooms.length && meeting !== null && rankRooms(p.all, origin, now, null).length > 0 };

  const rent = (kind: "room" | "meet", rooms: Pick[]): Option[] =>
    rooms.map((pick, i) => ({ kind, pick, rank: i === 0 ? "nearest" : i === 1 && pick.spot.paid!.operator !== rooms[0]!.spot.paid!.operator ? "other" : "more" }));

  if (ask.mode === "meet") {
    const byRoom = rent("meet", rooms);
    const byCalls: Option[] = calls.map((pick) => ({ kind: "calls", pick }));
    return { ...found, options: [...byRoom.slice(0, 1), ...byCalls.slice(0, 1), ...weave([byRoom.slice(1), byCalls.slice(1)])] };
  }
  const work = rankSpots(seats, origin, needs, ask.stay, now);
  return {
    ...found,
    options: weave<Option>([
      calls.map((pick) => ({ kind: "one", pick })),
      splits(work, rooms, { ...ask, at }, known, p.fromOrigin, now),
      // 整段時間都租：從現在到開會都要在可以訂的時段裡
      rent("room", known === null ? rooms : alternate(rooms.filter((r) => staysOpen(r.spot.paid!.hours, now, known) !== false).sort((a, b) => Number(isFlagged(a.spot)) - Number(isFlagged(b.spot)) || a.meters - b.meters))),
    ]),
  };
}

/** 每種各拿一個，輪流排 */
function weave<T>(lists: T[][]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) for (const l of lists) if (i < l.length) out.push(l[i]!);
  return out;
}
