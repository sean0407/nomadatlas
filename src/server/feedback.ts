// 意見回饋與每日使用次數。兩者都不存任何可以認出人的東西。
import spaces from "../../data/spaces.json";
import { MODES } from "@/spots/config";
import { MAX_FEEDBACK } from "@/spots/limits";
import type { Sql } from "./store";

export const FEEDBACK_KINDS = ["problem", "idea", "space", "privacy"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
/** 一天最多收幾則，避免有人灌爆免費資料庫 */
const DAILY_FEEDBACK = 300;

const INVISIBLE = /[\p{Cf}\p{Co}\p{Cn}\u2028\u2029]|(?!\n)\p{Cc}/gu;

export function feedbackText(x: unknown): string | null {
  if (typeof x !== "string" || x.length > MAX_FEEDBACK * 4) return null;
  const s = x.normalize("NFC").replace(/\r\n?/g, "\n").replace(INVISIBLE, " ").trim();
  return s && [...s].length <= MAX_FEEDBACK ? s : null;
}

export async function saveFeedback(sql: Sql, p: { kind: FeedbackKind; message: string; now: Date }): Promise<boolean> {
  const since = new Date(p.now.getTime() - 86_400_000);
  const r = await sql`insert into public.feedback (kind, message, created_at)
    select ${p.kind}, ${p.message}, ${p.now} where (select count(*) from public.feedback where created_at > ${since}) < ${DAILY_FEEDBACK}`;
  return r.count > 0;
}

/** 可以計數的動作；不在清單裡的一律不收 */
const COUNTED: ReadonlySet<string> = new Set([
  ...MODES.map((m) => `find_${m}`), "place", "report", "save", "share",
  ...Object.keys(spaces.operators).map((o) => `book_${o}`),
]);
export const isCounted = (x: unknown): x is string => typeof x === "string" && COUNTED.has(x);

export async function count(sql: Sql, name: string, now: Date): Promise<void> {
  const day = new Date(now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10); // 台北日期
  await sql`insert into public.daily_counts (day, name, n) values (${day}, ${name}, 1) on conflict (day, name) do update set n = daily_counts.n + 1`;
}
