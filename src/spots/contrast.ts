// 三個選擇都還沒有人確認時，光寫「離你最近」分不出差別。這裡替每一個找出一個不同的、算得出來的特點。
import { metersBetween } from "./decide";
import { walkMinutes, type Pick } from "./rank";
import type { SpotLite } from "./types";

export type Contrast =
  /** 這幾個裡面最近的 */
  | { kind: "closest" }
  /** 走路幾分鐘內有可以租的會議室 */
  | { kind: "room"; minutes: number }
  /** 旁邊還有幾個可以坐的地方，客滿時可以換 */
  | { kind: "backup"; n: number };

/** 走路幾分鐘內的會議室才值得提 */
const ROOM_MINUTES = 10;
/** 「旁邊」是直線幾公尺內 */
export const BESIDE_METERS = 200;

export function contrasts(picks: readonly Pick[], all: readonly SpotLite[]): Map<string, Contrast> {
  const out = new Map<string, Contrast>();
  const first = [...picks].sort((a, b) => a.meters - b.meters)[0];
  if (!first) return out;
  out.set(first.spot.id, { kind: "closest" });
  const seats = all.filter((s) => s.category !== "room");
  const rooms = all.filter((s) => s.paid?.room);
  const rest = picks.filter((p) => p !== first).map((p) => ({
    id: p.spot.id,
    room: Math.min(Infinity, ...rooms.filter((r) => r.id !== p.spot.id).map((r) => metersBetween(p.spot, r))),
    n: seats.filter((s) => s.id !== p.spot.id && metersBetween(p.spot, s) <= BESIDE_METERS).length,
  }));
  const byRoom = [...rest].sort((a, b) => a.room - b.room)[0];
  if (byRoom && byRoom.room < Infinity && walkMinutes(byRoom.room) <= ROOM_MINUTES) out.set(byRoom.id, { kind: "room", minutes: walkMinutes(byRoom.room) });
  for (const r of rest) if (!out.has(r.id) && r.n) out.set(r.id, { kind: "backup", n: r.n });
  return out;
}
