/** 回報：24 小時重複規則、人數、現場確認，以及資料庫裡沒有座標與權杖原值。資料全部虛構。 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { deleteAnswers, hasAnswered, saveIssue, saveReportIn, saveReports } from "@/server/reports";
import { fetchLive, fetchSpotLive, findSpot, type Sql } from "@/server/store";
import { deviceKey, newToken } from "@/server/tokens";
import { spotId } from "../fixtures/spots";
import { openTestDb, seedPlaces } from "./setup";

let sql: Sql;
const SPOT = spotId(1);
const T0 = new Date("2026-12-22T04:00:00Z");
const later = (hours: number, ms = 0) => new Date(T0.getTime() + hours * 3_600_000 + ms);

beforeAll(async () => {
  sql = await openTestDb();
});
afterAll(() => sql.end());
beforeEach(() => seedPlaces(sql, 2));

const say = (device: string, answer: boolean, now = T0, onSite = true) =>
  sql.begin((tx) => saveReportIn(tx, { spotId: SPOT, question: "wifi", answer, onSite, deviceKey: deviceKey(device, SPOT), now }));
const rows = async () => (await sql<{ n: number }[]>`select count(*)::int as n from public.spot_reports`)[0]!.n;

describe("回報規則", () => {
  it("24 小時內重答取代舊的；滿 24 小時另存一列，但人數仍算一個人", async () => {
    const a = newToken();
    expect(await say(a, true)).toEqual({ replaced: false });
    expect(await say(a, false, later(24, -1))).toEqual({ replaced: true });
    expect(await rows()).toBe(1);
    expect((await fetchSpotLive(sql, SPOT, later(24)))!.facts.wifi).toMatchObject({ status: "confirmed", answer: false, yes: 0, no: 1 });
    expect(await say(a, true, later(48))).toEqual({ replaced: false }); // 距離上一次超過 24 小時
    expect(await rows()).toBe(2);
    expect((await fetchSpotLive(sql, SPOT, later(49)))!.facts.wifi).toMatchObject({ status: "confirmed", answer: true, yes: 1, no: 0 });
  });

  it("剛好滿 24 小時就不算重複", async () => {
    const a = newToken();
    await say(a, true);
    expect(await say(a, true, later(24))).toEqual({ replaced: false });
  });

  it("同時送出 8 次也只有一列", async () => {
    const a = newToken();
    await Promise.all(Array.from({ length: 8 }, (_, i) => say(a, i % 2 === 0)));
    expect(await rows()).toBe(1);
  });

  it("比較早按下、卻比較晚寫入的回答，不會蓋掉新的，也不會多一列（審查補測）", async () => {
    const a = newToken();
    await say(a, false, later(0, 500));
    expect(await say(a, true, T0)).toEqual({ replaced: false });
    expect(await rows()).toBe(1);
    expect((await fetchSpotLive(sql, SPOT, later(1)))!.facts.wifi).toMatchObject({ answer: false });
  });

  it("不同裝置分開算；一天後從別處回答不會抹掉自己的現場確認", async () => {
    const [a, b] = [newToken(), newToken()];
    await say(a, true);
    await say(b, true);
    expect((await fetchSpotLive(sql, SPOT, later(1)))!.facts.wifi).toMatchObject({ status: "confirmed", yes: 2 });
    await say(a, false, later(30), false);
    expect((await fetchSpotLive(sql, SPOT, later(31)))!.facts.wifi).toMatchObject({ status: "confirmed", answer: true, yes: 2, no: 0 });
  });

  it("隱藏的回報不算；停用或隱藏的地點找不到", async () => {
    await say(newToken(), true);
    await sql`update public.spot_reports set hidden_at = now()`;
    expect((await fetchSpotLive(sql, SPOT, later(1)))!.facts).toEqual({});
    await sql`update public.spots set hidden_at = now() where id = ${SPOT}`;
    expect(await findSpot(sql, SPOT)).toBeNull();
    expect(await fetchSpotLive(sql, SPOT, T0)).toBeNull();
  });

  it("只存雜湊值；同一裝置在兩個地點的代號不同", async () => {
    const a = newToken();
    await say(a, true);
    const [r] = await sql`select * from public.spot_reports`;
    expect(JSON.stringify(r)).not.toContain(a);
    expect(r!.device_key).toMatch(/^[0-9a-f]{64}$/);
    expect(deviceKey(a, spotId(2))).not.toBe(r!.device_key);
  });

  it("除了店家的公開位置，沒有任何欄位可以放座標", async () => {
    const cols = await sql<{ t: string; c: string }[]>`select table_name as t, column_name as c from information_schema.columns
      where table_schema = 'public' and column_name ~* '(lat|lon|lng|coord|geo|position_|accuracy|ip|agent|email|phone)'`;
    expect(cols.map((c) => `${c.t}.${c.c}`).sort()).toEqual(["spot_introductions.tip", "spots.lat", "spots.lon"]);
  });
});

describe("一次送出多題", () => {
  it("全部存下來；任何一題失敗就全部不存", async () => {
    const key = deviceKey(newToken(), SPOT);
    const base = { spotId: SPOT, onSite: true, deviceKey: key, now: T0 };
    await saveReports(sql, { ...base, answers: [["wifi", true], ["outlets", false], ["calls", true]] });
    expect(await rows()).toBe(3);
    await expect(saveReports(sql, { ...base, now: later(30), answers: [["quiet", true], ["不存在" as never, true]] })).rejects.toThrow();
    expect(await rows()).toBe(3);
  });

  it("兩個請求同時送出、題目順序相反，不會互相卡住", async () => {
    const key = deviceKey(newToken(), SPOT);
    const all = [["wifi", true], ["outlets", true], ["quiet", true], ["calls", true], ["long_stay", true]] as ["wifi", boolean][];
    await Promise.all(Array.from({ length: 10 }, (_, i) => saveReports(sql, { spotId: SPOT, onSite: true, deviceKey: key, now: T0, answers: i % 2 ? all : [...all].reverse() })));
    expect(await rows()).toBe(5);
  });

  it("可以刪除自己的回答；別人的還在", async () => {
    const [a, b] = [newToken(), newToken()].map((t) => deviceKey(t, SPOT)) as [string, string];
    for (const k of [a, b]) await saveReports(sql, { spotId: SPOT, onSite: true, deviceKey: k, now: T0, answers: [["wifi", true]] });
    await saveIssue(sql, { spotId: SPOT, kind: "closed", onSite: false, deviceKey: a, now: T0 });
    expect(await hasAnswered(sql, a)).toBe(true);
    await deleteAnswers(sql, a);
    expect(await hasAnswered(sql, a)).toBe(false);
    expect(await hasAnswered(sql, b)).toBe(true);
    expect((await sql`select 1 from public.spot_issues`).length).toBe(0);
  });
});

describe("回報地點的問題", () => {
  const issue = (device: string, onSite = true, now = T0) => saveIssue(sql, { spotId: SPOT, kind: "closed", onSite, deviceKey: deviceKey(device, SPOT), now });
  const issues = async (now = later(1)) => (await fetchSpotLive(sql, SPOT, now))!.issues;

  it("只算在現場回報的不同人數；同一個人不重複；90 天後不再顯示", async () => {
    const a = newToken();
    await issue(a);
    await issue(a, true, later(1));
    await issue(newToken(), false);
    expect(await issues(later(2))).toEqual([{ kind: "closed", n: 1, last: later(1).toISOString() }]);
    await issue(newToken());
    expect((await issues(later(2)))[0]!.n).toBe(2);
    expect(await issues(later(24 * 90 + 2))).toEqual([]);
  });

  it("離開後再按一次，不會蓋掉在現場的回報", async () => {
    const a = newToken();
    await issue(a);
    await issue(a, false, later(1));
    expect(await issues(later(2))).toHaveLength(1);
  });

  it("之後有別人在現場回答，問題就不再顯示；自己回答不算", async () => {
    const a = newToken();
    await issue(a);
    await say(a, true, later(1));
    expect(await issues(later(2))).toHaveLength(1);
    await say(newToken(), true, later(2), false); // 不在現場的不算
    expect(await issues(later(3))).toHaveLength(1);
    await say(newToken(), true, later(3));
    expect(await issues(later(4))).toEqual([]);
  });
});

it("清單用的內容：有回報的地點、隱藏的地點", async () => {
  await say(newToken(), true);
  await sql`update public.spots set hidden_at = now() where id = ${spotId(2)}`;
  const r = await fetchLive(sql, later(1));
  expect(r.hidden).toEqual([spotId(2)]);
  expect(r.rows.map((x) => x.id)).toEqual([SPOT]);
  expect(r.rows[0]!.facts.wifi).toMatchObject({ status: "confirmed", yes: 1 });
});

it("離開後再回答，不會蓋掉在現場的回答", async () => {
  const a = newToken();
  await say(a, true);
  expect(await say(a, false, later(2), false)).toEqual({ replaced: false });
  expect((await fetchSpotLive(sql, SPOT, later(3)))!.facts.wifi).toMatchObject({ status: "confirmed", answer: true, yes: 1, no: 0 });
});

it("全站清單的查詢結果不隨回報人數變多；隱藏或停用的地點，內容也不送出", async () => {
  await sql`insert into public.spot_reports (spot_id, question, answer, on_site, device_key, reported_at)
    select ${SPOT}, 'wifi', n % 4 <> 0, n % 2 = 0, 'fake-' || n, ${T0} from generate_series(1, 2000) n`;
  const r = await fetchLive(sql, later(1));
  expect(r.rows[0]!.facts.wifi).toMatchObject({ status: "conflict", yes: 500, no: 500, onSite: true });
  expect(JSON.stringify(r).length).toBeLessThan(600);
  await sql`update public.spots set hidden_at = now() where id = ${SPOT}`;
  expect(await fetchLive(sql, later(1))).toEqual({ rows: [], hidden: [SPOT] });
  await sql`update public.spots set hidden_at = null, active = false where id = ${SPOT}`;
  expect(await fetchLive(sql, later(1))).toEqual({ rows: [], hidden: [SPOT] });
});
