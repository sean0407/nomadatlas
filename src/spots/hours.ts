// 介紹者填的營業時間：平日與週末各一段。沒填就是不知道，不猜。
import { TIMEZONE } from "./config";

export interface DayHours {
  open: string;
  close: string;
}
/** closed＝公休；null＝介紹者不確定 */
export type DaySpec = DayHours | "closed" | null;
export interface Hours {
  weekday: DaySpec;
  weekend: DaySpec;
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

function parseDay(x: unknown): DaySpec | undefined {
  if (x === null || x === undefined) return null;
  if (x === "closed") return "closed";
  if (typeof x !== "object") return undefined;
  const { open, close } = x as Record<string, unknown>;
  if (typeof open !== "string" || typeof close !== "string" || !TIME.test(open) || !TIME.test(close) || open === close) return undefined;
  return { open, close };
}

/** 驗證外部輸入；格式不對回傳 undefined，兩段都不知道回傳 null */
export function parseHours(x: unknown): Hours | null | undefined {
  if (x === null || x === undefined) return null;
  if (typeof x !== "object" || Array.isArray(x) || !("weekday" in x || "weekend" in x)) return undefined;
  const weekday = parseDay((x as Record<string, unknown>).weekday);
  const weekend = parseDay((x as Record<string, unknown>).weekend);
  if (weekday === undefined || weekend === undefined) return undefined;
  return weekday === null && weekend === null ? null : { weekday, weekend };
}

const FMT = new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function taipeiNow(now: Date): { day: number; min: number } {
  const p = Object.fromEntries(FMT.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday!), min: Number(p.hour) * 60 + Number(p.minute) };
}

/** 那一天（台北）寫的營業時間 */
export function dayOf(h: Hours | null, at: Date): DaySpec {
  const { day } = taipeiNow(at);
  return h ? (day === 0 || day === 6 ? h.weekend : h.weekday) : null;
}

export type OpenState =
  | { state: "unknown" }
  | { state: "closed" }
  /** minutesLeft＝離打烊還有幾分鐘 */
  | { state: "open"; minutesLeft: number; close: string };

/** 現在有沒有開（台北時間；close 早於 open 代表開到隔天） */
export function openState(h: Hours | null, now: Date): OpenState {
  if (!h) return { state: "unknown" };
  const { day, min } = taipeiNow(now);
  const spec = (d: number) => (d === 0 || d === 6 ? h.weekend : h.weekday);
  // 先看昨天是不是開過午夜、現在還沒打烊
  const y = spec((day + 6) % 7);
  if (y && y !== "closed" && toMin(y.close) < toMin(y.open) && min < toMin(y.close)) return { state: "open", minutesLeft: toMin(y.close) - min, close: y.close };
  const t = spec(day);
  if (t === null) return { state: "unknown" };
  if (t === "closed") return { state: "closed" };
  const open = toMin(t.open);
  const close = toMin(t.close) < open ? toMin(t.close) + 1440 : toMin(t.close);
  return min >= open && min < close ? { state: "open", minutesLeft: close - min, close: t.close } : { state: "closed" };
}
