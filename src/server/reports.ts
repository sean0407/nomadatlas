import { RULES, type Issue, type Question } from "@/spots/config";
import type { Sql, Tx } from "./store";

export interface NewReport {
  spotId: string;
  question: Question;
  answer: boolean;
  onSite: boolean;
  deviceKey: string;
  /** 隨介紹一起送出的回答 */
  introductionId?: string | null;
  now: Date;
}

/**
 * 同一裝置、同一地點、同一題：24 小時內取代舊的，超過就另存一列。
 * 只取代同一類的回答：回家後再答一次，不會蓋掉在現場的回答；一般回報和隨介紹送出的回答各自刪除，也不互相取代。
 * 計算人數時（store.ts）同一個人仍然只算一次。
 */
export async function saveReportIn(tx: Tx, r: NewReport): Promise<{ replaced: boolean }> {
  // 同一裝置連點兩下也只會有一列
  await tx`select pg_advisory_xact_lock(hashtextextended(${`${r.deviceKey}|${r.question}`}, 0))`;
  // 比較早按下、卻比較晚寫入的請求，不能蓋掉比較新的回答
  const same = tx`spot_id = ${r.spotId} and question = ${r.question} and device_key = ${r.deviceKey} and on_site = ${r.onSite} and introduction_id is not distinct from ${r.introductionId ?? null}::bigint`;
  const [newer] = await tx`select 1 from public.spot_reports where ${same} and reported_at > ${r.now} limit 1`;
  if (newer) return { replaced: false };
  const since = new Date(r.now.getTime() - RULES.repeatHours * 3_600_000);
  const updated = await tx`
    update public.spot_reports set answer = ${r.answer}, reported_at = ${r.now}
    where id = (select id from public.spot_reports where ${same} and reported_at > ${since} order by reported_at desc, id desc limit 1)`;
  if (updated.count) return { replaced: true };
  await tx`insert into public.spot_reports (spot_id, question, answer, on_site, device_key, introduction_id, reported_at)
    values (${r.spotId}, ${r.question}, ${r.answer}, ${r.onSite}, ${r.deviceKey}, ${r.introductionId ?? null}, ${r.now})`;
  return { replaced: false };
}

/** 一次存一個地點的多題回答：全部成功或全部不存 */
export async function saveReports(sql: Sql, p: Omit<NewReport, "question" | "answer" | "introductionId"> & { answers: [Question, boolean][] }): Promise<void> {
  const { answers, ...rest } = p;
  await sql.begin(async (tx) => {
    // 依固定順序取得鎖，兩個請求同時送出才不會互相卡住
    for (const [question, answer] of [...answers].sort((a, b) => a[0].localeCompare(b[0]))) await saveReportIn(tx, { ...rest, question, answer });
  });
}

/** 這個裝置有沒有回答過這個地點（隨介紹送出的不算，那個在「我的介紹」管理） */
export async function hasAnswered(sql: Sql, deviceKey: string): Promise<boolean> {
  const rows = await sql`select 1 from public.spot_reports where device_key = ${deviceKey} and introduction_id is null union all select 1 from public.spot_issues where device_key = ${deviceKey} limit 1`;
  return rows.length > 0;
}

/** 刪除這個裝置對這個地點的回答與問題回報 */
export async function deleteAnswers(sql: Sql, deviceKey: string): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`delete from public.spot_reports where device_key = ${deviceKey} and introduction_id is null`;
    await tx`delete from public.spot_issues where device_key = ${deviceKey}`;
  });
}

/** 回報地點本身的問題。不在現場的再回報一次，不會蓋掉之前在現場的回報 */
export async function saveIssue(sql: Sql, p: { spotId: string; kind: Issue; onSite: boolean; deviceKey: string; now: Date }): Promise<void> {
  await sql`insert into public.spot_issues (spot_id, kind, on_site, device_key, reported_at) values (${p.spotId}, ${p.kind}, ${p.onSite}, ${p.deviceKey}, ${p.now})
    on conflict (spot_id, kind, device_key) do update set on_site = excluded.on_site, reported_at = excluded.reported_at
    where excluded.on_site or not spot_issues.on_site`;
}
