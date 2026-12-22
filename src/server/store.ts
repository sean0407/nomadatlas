// 資料庫讀取。函式都接收連線，測試可直接呼叫。
import type postgres from "postgres";
import { RULES, type Issue, type Question } from "@/spots/config";
import type { Hours } from "@/spots/hours";
import type { LiveRow } from "@/spots/payload";
import { factsFor, isStale, type Report } from "@/spots/trust";
import { NO_LIVE, type IssueReport, type Live } from "@/spots/types";

export type Sql = ReturnType<typeof postgres>;
export type Tx = Parameters<Parameters<Sql["begin"]>[1]>[0];

interface ReportRow {
  spot_id: string;
  question: Question;
  answer: boolean;
  on_site: boolean;
  /** 幾個人這樣回答，以及其中最近一次的時間 */
  n: number;
  at: Date;
}

const toReport = (r: ReportRow): Report => ({ question: r.question, answer: r.answer, onSite: r.on_site, at: r.at, n: r.n });
const staleBefore = (now: Date) => new Date(now.getTime() - RULES.staleDays * 86_400_000);

/** 有效的回報：隱藏的回報、隱藏的介紹與隱藏的介紹者，回答都不算 */
const VALID_REPORTS = `public.spot_reports r left join public.spot_introductions ri on ri.id = r.introduction_id left join public.spot_introducers rp on rp.id = ri.introducer_id`;
const VALID = `r.hidden_at is null and ri.hidden_at is null and rp.hidden_at is null`;
/** 只送出看得到的地點 */
const visible = (sql: Sql, spotId?: string) => (spotId ? sql`= ${spotId}` : sql`in (select id from public.spots where active and hidden_at is null)`);

/**
 * 每個人對每一題各取「最新的現場回報」與「最新的非現場回報」，所以人數就是不同的人（裝置）數。
 * 隨介紹送出的回答算介紹者那個人的，他換裝置重新介紹也不會變成兩個人。
 * 在資料庫裡就加總好，每題最多 8 列（是否、現場、過期），不會隨回報數變多。
 */
function reportRows(sql: Sql, now: Date, spotId?: string) {
  return sql<ReportRow[]>`
    with latest as (
      select distinct on (r.spot_id, r.question, person, r.on_site) r.spot_id, r.question, r.answer, r.on_site, r.reported_at, coalesce(ri.device_key, r.device_key) as person
      from ${sql.unsafe(VALID_REPORTS)} where ${sql.unsafe(VALID)} and r.spot_id ${visible(sql, spotId)}
      order by r.spot_id, r.question, person, r.on_site, r.reported_at desc, r.id desc)
    select spot_id, question, answer, on_site, count(*)::int as n, max(reported_at) as at from latest
    group by spot_id, question, answer, on_site, reported_at < ${staleBefore(now)}`;
}

/** 現場回報的問題。之後有別人在現場回答過這個地方的條件，代表問題多半已經不在了，就不再算 */
function issueRows(sql: Sql, now: Date, spotId?: string) {
  return sql<{ spot_id: string; kind: Issue; n: number; last: Date }[]>`
    select i.spot_id, i.kind, count(*)::int as n, max(i.reported_at) as last from public.spot_issues i
    where i.on_site and i.hidden_at is null and i.reported_at > ${staleBefore(now)} and i.spot_id ${visible(sql, spotId)}
      and not exists (select 1 from ${sql.unsafe(VALID_REPORTS)} where r.spot_id = i.spot_id and r.on_site and ${sql.unsafe(VALID)} and r.device_key <> i.device_key and r.reported_at > i.reported_at)
    group by i.spot_id, i.kind order by i.spot_id, n desc, i.kind`;
}

interface IntroRow {
  spot_id: string;
  hours: Hours | null;
  hours_on_site: boolean;
  hours_at: Date;
}

function introRows(sql: Sql, spotId?: string) {
  return sql<IntroRow[]>`
    select i.spot_id, i.hours, i.hours_on_site, i.hours_at from public.spot_introductions i join public.spot_introducers p on p.id = i.introducer_id
    where i.hidden_at is null and p.hidden_at is null and i.spot_id ${visible(sql, spotId)}`;
}

/** 最近一位介紹者填的營業時間；太舊就當作不知道，不拿來判斷現在有沒有開 */
function freshHours(rows: IntroRow[], now: Date): Pick<Live, "hours" | "hoursFrom"> {
  const r = rows.filter((x) => x.hours && !isStale(x.hours_at, now)).sort((a, b) => b.hours_at.getTime() - a.hours_at.getTime())[0];
  return r ? { hours: r.hours, hoursFrom: { onSite: r.hours_on_site, at: r.hours_at.toISOString() } } : { hours: null, hoursFrom: null };
}

const toIssue = (r: { kind: Issue; n: number; last: Date }): IssueReport => ({ kind: r.kind, n: r.n, last: r.last.toISOString() });

/** 所有有人回報過的地點，加上管理者隱藏與已經停用的地點（瀏覽器裡的清單可能還是舊的） */
export async function fetchLive(sql: Sql, now: Date): Promise<{ rows: LiveRow[]; hidden: string[] }> {
  const [reports, intros, issues, hidden] = await Promise.all([
    reportRows(sql, now), introRows(sql), issueRows(sql, now),
    sql<{ id: string }[]>`select id from public.spots where hidden_at is not null or not active order by id`,
  ]);
  const by = new Map<string, { reports: ReportRow[]; intros: IntroRow[]; issues: IssueReport[] }>();
  const at = (id: string) => {
    let x = by.get(id);
    if (!x) by.set(id, (x = { reports: [], intros: [], issues: [] }));
    return x;
  };
  for (const r of reports) at(r.spot_id).reports.push(r);
  for (const r of intros) at(r.spot_id).intros.push(r);
  for (const r of issues) at(r.spot_id).issues.push(toIssue(r));
  return {
    hidden: hidden.map((r) => r.id),
    rows: [...by].map(([id, x]) => ({ id, facts: factsFor(x.reports.map(toReport), now), ...freshHours(x.intros, now), introduced: x.intros.length > 0, issues: x.issues })),
  };
}

export async function fetchSpotLive(sql: Sql, id: string, now: Date): Promise<Live | null> {
  if (!(await findSpot(sql, id))) return null;
  const [reports, intros, issues] = await Promise.all([reportRows(sql, now, id), introRows(sql, id), issueRows(sql, now, id)]);
  return { ...NO_LIVE, facts: factsFor(reports.map(toReport), now), ...freshHours(intros, now), introduced: intros.length > 0, issues: issues.map(toIssue) };
}

export async function findSpot(sql: Sql, id: string): Promise<{ lat: number; lon: number } | null> {
  const [s] = await sql<{ lat: number; lon: number }[]>`select lat, lon from public.spots where id = ${id} and active and hidden_at is null`;
  return s ?? null;
}
