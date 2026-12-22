// 可信度：把每個人的回報整理成一個誠實的狀態。
// 有現場回報時只看現場回報；都沒有，或現場回報都過期了而別人最近才提到，就看「有人提到」。同一層裡有人說有、有人說沒有 → 「說法不一」，不替使用者選邊。
import { RULES, type Question } from "./config";

export interface Report {
  question: Question;
  answer: boolean;
  onSite: boolean;
  at: Date;
  /** 幾個人這樣回答；沒寫就是一個人 */
  n?: number;
}

export type FactStatus = "confirmed" | "mentioned" | "stale" | "conflict";

export interface Fact {
  status: FactStatus;
  /** 說法不一時是 null */
  answer: boolean | null;
  yes: number;
  no: number;
  /** 這些人是不是在現場回報的 */
  onSite: boolean;
  /** 最近一次回報（ISO 日期時間） */
  last: string;
  /** 說法不一時，資料是不是也過期了 */
  old: boolean;
}

export type Facts = Partial<Record<Question, Fact>>;

const DAY = 86_400_000;

export function isStale(at: Date, now: Date): boolean {
  return now.getTime() - at.getTime() > RULES.staleDays * DAY;
}

/** 一題的狀態；沒有任何回報時回傳 undefined（畫面顯示「還沒有人確認」） */
export function factFor(reports: readonly Report[], now: Date): Fact | undefined {
  if (!reports.length) return undefined;
  const recent = reports.filter((r) => !isStale(r.at, now));
  const pool = recent.length ? recent : reports;
  const onSite = pool.some((r) => r.onSite);
  const tier = pool.filter((r) => r.onSite === onSite);
  const fresh = recent.length ? tier : [];
  const used = fresh.length ? fresh : tier;
  let yes = 0;
  let no = 0;
  let at = 0;
  for (const r of used) {
    if (r.answer) yes += r.n ?? 1;
    else no += r.n ?? 1;
    at = Math.max(at, r.at.getTime());
  }
  const last = new Date(at).toISOString();
  const old = !fresh.length;
  if (yes && no) return { status: "conflict", answer: null, yes, no, onSite, last, old };
  return { status: old ? "stale" : onSite ? "confirmed" : "mentioned", answer: yes > 0, yes, no, onSite, last, old };
}

export function factsFor(reports: readonly Report[], now: Date): Facts {
  const by = new Map<Question, Report[]>();
  for (const r of reports) {
    const same = by.get(r.question);
    if (same) same.push(r);
    else by.set(r.question, [r]);
  }
  const out: Facts = {};
  for (const [q, rs] of by) {
    const f = factFor(rs, now);
    if (f) out[q] = f;
  }
  return out;
}
