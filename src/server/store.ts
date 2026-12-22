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
  reported_at: Date;
}

const toReport = (r: ReportRow): Report => ({ question: r.question, answer: r.answer, onSite: r.on_site, at: r.reported_at });

/**
 * 每個人對每一題各取「最新的現場回報」與「最新的非現場回報」，所以人數就是不同的人（裝置）數。
 * 隨介紹送出的回答算介紹者那個人的，他換裝置重新介紹也不會變成兩個人。
 * 隱藏的回報、隱藏的介紹與隱藏的介紹者，回答都不算。
 */
function reportRows(sql: Sql, spotId?: string) {
  return sql<ReportRow[]>`
    select distinct on (r.spot_id, r.question, person, r.on_site) r.spot_id, r.question, r.answer, r.on_site, r.reported_at, coalesce(i.device_key, r.device_key) as person
    from public.spot_reports r left join public.spot_introductions i on i.id = r.introduction_id left join public.spot_introducers p on p.id = i.introducer_id
    where r.hidden_at is null and i.hidden_at is null and p.hidden_at is null ${spotId ? sql`and r.spot_id = ${spotId}` : sql``}
    order by r.spot_id, r.question, person, r.on_site, r.reported_at desc, r.id desc`;
}

/** 現場回報的問題。之後有別人在現場回答過這個地方的條件，代表問題多半已經不在了，就不再算 */
function issueRows(sql: Sql, now: Date, spotId?: string) {
  const since = new Date(now.getTime() - RULES.staleDays * 86_400_000);
  return sql<{ spot_id: string; kind: Issue; n: number; last: Date }[]>`
    select i.spot_id, i.kind, count(*)::int as n, max(i.reported_at) as last from public.spot_issues i
    where i.on_site and i.hidden_at is null and i.reported_at > ${since} ${spotId ? sql`and i.spot_id = ${spotId}` : sql``}
      and not exists (select 1 from public.spot_reports r where r.spot_id = i.spot_id and r.on_site and r.hidden_at is null and r.device_key <> i.device_key and r.reported_at > i.reported_at)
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
    where i.hidden_at is null and p.hidden_at is null ${spotId ? sql`and i.spot_id = ${spotId}` : sql``}`;
}

/** 最近一位介紹者填的營業時間；太舊就當作不知道，不拿來判斷現在有沒有開 */
function freshHours(rows: IntroRow[], now: Date): Pick<Live, "hours" | "hoursFrom"> {
  const r = rows.filter((x) => x.hours && !isStale(x.hours_at, now)).sort((a, b) => b.hours_at.getTime() - a.hours_at.getTime())[0];
  return r ? { hours: r.hours, hoursFrom: { onSite: r.hours_on_site, at: r.hours_at.toISOString() } } : { hours: null, hoursFrom: null };
}

const toIssue = (r: { kind: Issue; n: number; last: Date }): IssueReport => ({ kind: r.kind, n: r.n, last: r.last.toISOString() });

/** 所有有人回報過的地點，加上管理者隱藏的地點 */
export async function fetchLive(sql: Sql, now: Date): Promise<{ rows: LiveRow[]; hidden: string[] }> {
  const [reports, intros, issues, hidden] = await Promise.all([
    reportRows(sql), introRows(sql), issueRows(sql, now),
    sql<{ id: string }[]>`select id from public.spots where hidden_at is not null order by id`,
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
  const [reports, intros, issues] = await Promise.all([reportRows(sql, id), introRows(sql, id), issueRows(sql, now, id)]);
  return { ...NO_LIVE, facts: factsFor(reports.map(toReport), now), ...freshHours(intros, now), introduced: intros.length > 0, issues: issues.map(toIssue) };
}

export async function findSpot(sql: Sql, id: string): Promise<{ lat: number; lon: number } | null> {
  const [s] = await sql<{ lat: number; lon: number }[]>`select lat, lon from public.spots where id = ${id} and active and hidden_at is null`;
  return s ?? null;
}
