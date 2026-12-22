/** 創始介紹者：邀請、署名、感謝、刪除、管理指令。暱稱與內容全部虛構。 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runAdmin } from "@/server/admin";
import { count as countOne, saveFeedback } from "@/server/feedback";
import { createInvite, deleteIntroducer, deleteIntroduction, fetchIntroductions, findIntroducer, introduce, join, myIntroduction, myIntroductions, thank } from "@/server/introducers";
import { createList, fetchList } from "@/server/lists";
import { saveIssue, saveReports } from "@/server/reports";
import { fetchSpotLive, type Sql } from "@/server/store";
import { nickname } from "@/spots/text";
import { deviceKey, newToken } from "@/server/tokens";
import { spotId } from "../fixtures/spots";
import { openTestDb, seedPlaces } from "./setup";

let sql: Sql;
const SPOT = spotId(1);
const NOW = new Date("2026-12-22T04:00:00Z");
const DAY = 86_400_000;
const NOBODY = { device: null, introducer: null };

beforeAll(async () => {
  sql = await openTestDb();
});
afterAll(() => sql.end());
beforeEach(() => seedPlaces(sql, 2));

async function newIntroducer(name: string) {
  const { code } = await createInvite(sql, 14, NOW);
  const r = await join(sql, { code, nickname: nickname(name)!, now: NOW });
  if (typeof r === "string") throw new Error(r);
  return { token: r.token, device: newToken(), ...(await findIntroducer(sql, r.token))! };
}
const write = (p: { id: string; device: string }, over: Partial<Parameters<typeof introduce>[1]> = {}) =>
  introduce(sql, { spotId: SPOT, introducerId: p.id, device: p.device, answers: [["wifi", true], ["outlets", true]], tip: "二樓靠窗很安靜", hours: null, onSite: true, now: NOW, ...over });
const count = async (table: string) => (await sql<{ n: number }[]>`select count(*)::int as n from ${sql(table)}`)[0]!.n;

describe("邀請", () => {
  it("只能用一次；亂猜、撤銷、到期的都不行", async () => {
    const a = await createInvite(sql, 14, NOW);
    expect(typeof (await join(sql, { code: a.code, nickname: nickname("虛構甲")!, now: NOW }))).toBe("object");
    expect(await join(sql, { code: a.code, nickname: nickname("虛構乙")!, now: NOW })).toBe("invalid");
    expect(await join(sql, { code: newToken(), nickname: nickname("虛構乙")!, now: NOW })).toBe("invalid");
    expect(await join(sql, { code: "x' or 1=1", nickname: nickname("虛構乙")!, now: NOW })).toBe("invalid");
    const b = await createInvite(sql, 14, NOW);
    await runAdmin(sql, ["revoke", String(b.id)], { site: "", now: NOW });
    expect(await join(sql, { code: b.code, nickname: nickname("虛構乙")!, now: NOW })).toBe("invalid");
    const c = await createInvite(sql, 14, NOW);
    expect(await join(sql, { code: c.code, nickname: nickname("虛構乙")!, now: new Date(NOW.getTime() + 14 * DAY) })).toBe("invalid");
    expect(typeof (await join(sql, { code: c.code, nickname: nickname("虛構乙")!, now: new Date(NOW.getTime() + 14 * DAY - 1) }))).toBe("object");
  });

  it("同一個連結同時送出 6 次，只有一次成功", async () => {
    const { code } = await createInvite(sql, 14, NOW);
    const r = await Promise.all(Array.from({ length: 6 }, (_, i) => join(sql, { code, nickname: nickname(`虛構 ${i}`)!, now: NOW })));
    expect(r.filter((x) => typeof x === "object")).toHaveLength(1);
    expect(await count("spot_introducers")).toBe(1);
  });

  it("暱稱重複（含大小寫、全形）時邀請還能再用", async () => {
    await newIntroducer("Fake Bean");
    const { code } = await createInvite(sql, 14, NOW);
    expect(await join(sql, { code, nickname: nickname("ｆａｋｅ bean")!, now: NOW })).toBe("taken");
    expect(typeof (await join(sql, { code, nickname: nickname("Other Bean")!, now: NOW }))).toBe("object");
  });

  it("資料庫沒有邀請碼與介紹者權杖的原值", async () => {
    const { code } = await createInvite(sql, 14, NOW);
    const p = await newIntroducer("虛構甲");
    await write(p);
    const dump = JSON.stringify([await sql`select * from public.spot_invites`, await sql`select * from public.spot_introducers`, await sql`select * from public.spot_introductions`, await sql`select * from public.spot_reports`]);
    for (const secret of [code, p.token, p.device]) expect(dump).not.toContain(secret);
  });
});

describe("介紹與感謝", () => {
  it("介紹後有署名與回答；再寫一次是更新，不會多一則", async () => {
    const p = await newIntroducer("虛構甲");
    const hours = { weekday: { open: "09:00", close: "18:00" }, weekend: "closed" as const };
    await write(p);
    await write(p, { tip: "改成三樓", hours });
    const list = await fetchIntroductions(sql, SPOT, NOBODY);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ nickname: "虛構甲", tip: "改成三樓", hours, onSite: true, thanks: 0, own: false, thanked: false });
    const spot = (await fetchSpotLive(sql, SPOT, NOW))!;
    expect(spot).toMatchObject({ introduced: true, hours });
    expect(spot.facts.wifi).toMatchObject({ status: "confirmed", yes: 1 });
    expect((await fetchSpotLive(sql, SPOT, new Date(NOW.getTime() + 91 * DAY)))!.hours).toBeNull(); // 太舊的營業時間不拿來用
  });

  it("感謝不含本人、同一裝置不重複，別人才算", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    const id = (await fetchIntroductions(sql, SPOT, NOBODY))[0]!.id;
    expect(await thank(sql, id, { device: newToken(), introducerId: p.id })).toBe("own"); // 換裝置但身分是本人
    expect(await thank(sql, id, { device: p.device, introducerId: null })).toBe("own"); // 清掉身分但同一裝置
    const friend = newToken();
    await Promise.all([1, 2, 3].map(() => thank(sql, id, { device: friend, introducerId: null })));
    await thank(sql, id, { device: newToken(), introducerId: null });
    const seen = (await fetchIntroductions(sql, SPOT, { device: friend, introducer: null }))[0]!;
    expect(seen).toMatchObject({ thanks: 2, thanked: true, own: false });
    expect((await fetchIntroductions(sql, SPOT, { device: p.device, introducer: p }))[0]).toMatchObject({ own: true, thanked: false });
    expect((await myIntroductions(sql, p.id))[0]).toMatchObject({ thanks: 2, available: true });
    expect(await thank(sql, 999, { device: friend, introducerId: null })).toBe("not_found");
  });

  it("刪除一則：介紹與回答消失，其他地點和別人的回報還在", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    await write(p, { spotId: spotId(2) });
    const other = newToken();
    await saveReports(sql, { spotId: SPOT, answers: [["wifi", false]], onSite: true, deviceKey: deviceKey(other, SPOT), now: NOW });
    expect(await deleteIntroduction(sql, p.id, SPOT)).toBe(true);
    expect(await deleteIntroduction(sql, p.id, SPOT)).toBe(false);
    expect((await fetchSpotLive(sql, SPOT, NOW))!.facts).toEqual({ wifi: expect.objectContaining({ yes: 0, no: 1 }) });
    expect((await myIntroductions(sql, p.id)).map((i) => i.spotId)).toEqual([spotId(2)]);
  });

  it("全部刪除：暱稱、介紹、感謝、回答都不留；身分失效", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    await thank(sql, (await fetchIntroductions(sql, SPOT, NOBODY))[0]!.id, { device: newToken(), introducerId: null });
    expect(await deleteIntroducer(sql, p.id)).toBe(true);
    for (const t of ["spot_introducers", "spot_introductions", "spot_thanks", "spot_reports"]) expect(await count(t), t).toBe(0);
    expect(await findIntroducer(sql, p.token)).toBeNull();
    expect(await fetchSpotLive(sql, SPOT, NOW)).toMatchObject({ introduced: false, facts: {} });
  });
});

describe("介紹與回答的關係（審查補測）", () => {
  const facts = async () => (await fetchSpotLive(sql, SPOT, NOW))!.facts;

  it("隱藏一則介紹，隨它送出的回答也不算；恢復後又算；別人的回報不受影響", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    await saveReports(sql, { spotId: SPOT, answers: [["quiet", true]], onSite: true, deviceKey: deviceKey(newToken(), SPOT), now: NOW });
    await runAdmin(sql, ["hide", "introduction", "1"], { site: "", now: NOW });
    expect(Object.keys(await facts())).toEqual(["quiet"]);
    await runAdmin(sql, ["unhide", "introduction", "1"], { site: "", now: NOW });
    expect(Object.keys(await facts()).sort()).toEqual(["outlets", "quiet", "wifi"]);
  });

  it("介紹者換裝置再介紹一次，仍然只算一個人", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    await write({ ...p, device: newToken() }, { now: new Date(NOW.getTime() + 1000) });
    expect((await facts()).wifi).toMatchObject({ yes: 1, no: 0 });
  });

  it("之後用一般回報重答，就不再算在介紹名下：刪除介紹時留著", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    await saveReports(sql, { spotId: SPOT, answers: [["wifi", false]], onSite: true, deviceKey: deviceKey(p.device, SPOT), now: new Date(NOW.getTime() + 1000) });
    await deleteIntroduction(sql, p.id, SPOT);
    expect(await facts()).toEqual({ wifi: expect.objectContaining({ yes: 0, no: 1 }) });
  });

  it("更新和刪除同時發生，不會留下沒有主人的回答", async () => {
    const p = await newIntroducer("虛構甲");
    for (let i = 0; i < 15; i++) {
      await write(p, { answers: [["wifi", true]] });
      await Promise.all([write(p, { answers: [["wifi", true], ["outlets", true], ["quiet", true]] }), deleteIntroduction(sql, p.id, SPOT)]);
      const left = await count("spot_introductions");
      if (!left) expect(await count("spot_reports")).toBe(0);
      await deleteIntroduction(sql, p.id, SPOT);
      expect(await count("spot_reports")).toBe(0);
    }
  });

  it("回答由資料庫綁在介紹上：介紹那一列一消失，回答就跟著消失（不靠程式記得刪）", async () => {
    await write(await newIntroducer("虛構甲"));
    expect(await count("spot_reports")).toBe(2);
    await sql`delete from public.spot_introductions`;
    expect(await count("spot_reports")).toBe(0);
  });

  it("超過 20 則介紹時，介紹者仍然讀得到自己原本寫的內容", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    for (let i = 0; i < 20; i++) await write(await newIntroducer(`虛構路人 ${i}`), { now: new Date(NOW.getTime() + (i + 1) * 1000) });
    expect((await fetchIntroductions(sql, SPOT, { device: p.device, introducer: p })).some((i) => i.own)).toBe(false);
    expect(await myIntroduction(sql, p.id, SPOT)).toEqual({ tip: "二樓靠窗很安靜", hours: null });
    expect(await myIntroduction(sql, p.id, spotId(2))).toBeNull();
  });

  it("營業時間附上是不是在現場填、什麼時候填", async () => {
    await write(await newIntroducer("虛構甲"), { onSite: false, hours: { weekday: { open: "09:00", close: "18:00" }, weekend: null } });
    expect((await fetchSpotLive(sql, SPOT, NOW))!.hoursFrom).toEqual({ onSite: false, at: NOW.toISOString() });
  });

  it("只更新別的內容時，營業時間保留原本的確認時間；重新確認才會更新；清掉就沒有", async () => {
    const p = await newIntroducer("虛構甲");
    const hours = { weekday: { open: "09:00", close: "18:00" }, weekend: null };
    const at = (days: number) => new Date(NOW.getTime() + days * DAY);
    await write(p, { onSite: false, hours });
    await write(p, { onSite: true, hours: undefined, tip: "只改留言", now: at(60) });
    expect(await fetchSpotLive(sql, SPOT, at(61))).toMatchObject({ hours, hoursFrom: { onSite: false, at: NOW.toISOString() } });
    expect((await fetchSpotLive(sql, SPOT, at(91)))!.hours).toBeNull(); // 從原本填的那天起算
    await write(p, { onSite: true, hours, now: at(92) });
    expect((await fetchSpotLive(sql, SPOT, at(93)))!.hoursFrom).toEqual({ onSite: true, at: at(92).toISOString() });
    await write(p, { hours: null, now: at(94) });
    expect((await fetchSpotLive(sql, SPOT, at(95)))!.hours).toBeNull();
  });

  it("比較早送出、比較晚寫入的介紹整則略過，不會一半新一半舊", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p, { tip: "新的", answers: [["wifi", false]], now: new Date(NOW.getTime() + 500) });
    await write(p, { tip: "舊的", answers: [["wifi", true], ["quiet", true]], now: NOW });
    expect((await fetchIntroductions(sql, SPOT, NOBODY))[0]!.tip).toBe("新的");
    expect(await fetchSpotLive(sql, SPOT, new Date(NOW.getTime() + 1000))).toMatchObject({ facts: { wifi: { answer: false } } });
    expect(await count("spot_reports")).toBe(1);
  });

});

describe("管理指令", () => {
  const admin = (...args: string[]) => runAdmin(sql, args, { site: "http://localhost:3200/", now: NOW });

  it("產生的連結可以用，清單只顯示狀態、不顯示連結", async () => {
    const out = await admin("invite", "--count", "2", "--days", "7");
    const codes = out.slice(1).map((l) => /http:\/\/localhost:3200\/zh-tw\/join#([\w-]{43})$/.exec(l)![1]!);
    expect(new Set(codes).size).toBe(2);
    await join(sql, { code: codes[0], nickname: nickname("虛構甲")!, now: NOW });
    const list = (await admin("invites")).join("\n");
    expect(list).toMatch(/#2 {2}未用[^\n]*\n#1 {2}已用/);
    for (const c of codes) expect(list).not.toContain(c);
    await expect(admin("revoke", "1")).rejects.toThrow("沒有可以撤銷");
    await expect(admin("invite", "--days", "0")).rejects.toThrow("1 到 90");
  });

  it("隱藏與恢復：介紹、介紹者、回報、地點、分享清單", async () => {
    const p = await newIntroducer("虛構甲");
    await write(p);
    const shown = async () => (await fetchIntroductions(sql, SPOT, NOBODY)).length;
    await admin("hide", "introduction", "1");
    expect(await shown()).toBe(0);
    await write(p, { tip: "想繞過隱藏" }); // 更新不會讓它重新出現
    expect(await shown()).toBe(0);
    await admin("unhide", "introduction", "1");
    expect(await shown()).toBe(1);
    await admin("hide", "introducer", "虛構甲");
    expect(await shown()).toBe(0);
    expect((await fetchSpotLive(sql, SPOT, NOW))!.facts).toEqual({});
    expect((await findIntroducer(sql, p.token))!.hidden).toBe(true);
    await admin("unhide", "introducer", "虛構甲");
    await admin("hide", "report", "1");
    expect(Object.keys((await fetchSpotLive(sql, SPOT, NOW))!.facts)).toHaveLength(1);
    const l = (await createList(sql, { title: "虛構清單", spotIds: [SPOT], owner: newToken() }))!;
    await admin("hide", "list", `http://localhost:3200/en/list#${l.slug}`);
    expect(await fetchList(sql, l.slug)).toBeNull();
    await admin("hide", "spot", `http://localhost:3200/en/place?id=${SPOT}`);
    expect(await fetchSpotLive(sql, SPOT, NOW)).toBeNull();
    await expect(admin("hide", "introducer", "沒有這個人")).rejects.toThrow("找不到");
    await expect(admin("hide", "table", "x")).rejects.toThrow();
  });

  it("刪除介紹者要加 --yes", async () => {
    await write(await newIntroducer("虛構甲"));
    const id = /--id ([0-9a-f-]{36})$/.exec((await admin("delete-introducer", "虛構甲"))[0]!)![1]!;
    expect((await admin("delete-introducer", "虛構甲", "--id", spotId(9)))[0]).toContain("會永久刪除"); // 編號不同：只顯示，不刪除
    expect((await admin("delete-introducer", "虛構甲", "--yes"))[0]).toContain("會永久刪除");
    expect(await count("spot_introducers")).toBe(1);
    await admin("delete-introducer", "虛構甲", "--id", id);
    expect(await count("spot_introducers")).toBe(0);
  });

  it("問題回報與意見：看得到、處理完可以刪除；使用次數只有數字", async () => {
    await saveIssue(sql, { spotId: SPOT, kind: "closed", onSite: true, deviceKey: deviceKey(newToken(), SPOT), now: NOW });
    expect((await admin("issues"))[0]).toContain("歇業｜現場");
    await admin("hide", "issue", "1");
    expect((await fetchSpotLive(sql, SPOT, NOW))!.issues).toEqual([]);
    expect(await saveFeedback(sql, { kind: "idea", message: "第一行\n第二行\u001b[31m", now: NOW })).toBe(true);
    const line = (await admin("feedback"))[0]!;
    expect(line).toContain("第一行 / 第二行");
    expect(line).not.toMatch(/[\n\u001b]/);
    await admin("feedback-done", "1");
    expect(await admin("feedback")).toEqual(["沒有意見"]);
    for (let i = 0; i < 3; i++) await countOne(sql, "find_work", NOW);
    expect((await admin("stats")).join("\n")).toMatch(/find_work {2}3/);
  });

  it("一天的意見有上限，不會灌爆資料庫", async () => {
    await sql`insert into public.feedback (kind, message, created_at) select 'idea', 'x', ${NOW} from generate_series(1, 99)`;
    const next = (ms: number) => saveFeedback(sql, { kind: "idea", message: "再一則", now: new Date(NOW.getTime() + ms) });
    expect((await Promise.all([next(1000), next(1000), next(1000)])).filter(Boolean)).toHaveLength(1); // 同時送也不會超過
    expect(await saveFeedback(sql, { kind: "privacy", message: "另一類不受影響", now: NOW })).toBe(true);
    expect(await next(DAY + 1000)).toBe(true);
  });
});

describe("介紹附帶的回答和一般回報分開", () => {
  const live = async () => (await fetchSpotLive(sql, SPOT, new Date(NOW.getTime() + 10 * 60_000)))!;

  it("介紹後再一般回報：人數仍是一人；刪除介紹者時介紹的回答一起刪除，一般回報留著可以自己刪", async () => {
    const { code } = await createInvite(sql, 14, NOW);
    const joined = await join(sql, { code, nickname: nickname("虛構分開")!, now: NOW });
    if (typeof joined === "string") throw new Error(joined);
    const who = (await findIntroducer(sql, joined.token))!;
    const device = newToken();
    await introduce(sql, { spotId: SPOT, introducerId: who.id, device, answers: [["wifi", true]], tip: null, hours: undefined, onSite: true, now: NOW });
    await saveReports(sql, { spotId: SPOT, answers: [["wifi", false]], onSite: true, deviceKey: deviceKey(device, SPOT), now: new Date(NOW.getTime() + 60_000) });
    expect((await live()).facts.wifi).toMatchObject({ answer: false, yes: 0, no: 1 });
    expect((await sql`select 1 from public.spot_reports where introduction_id is not null`).length).toBe(1);
    await deleteIntroducer(sql, who.id);
    const left = await sql`select answer, introduction_id from public.spot_reports`;
    expect(left.map((r) => ({ ...r }))).toEqual([{ answer: false, introduction_id: null }]);
  });

  it("被隱藏的介紹者在現場的回答，不會讓別人回報的問題消失", async () => {
    await saveIssue(sql, { spotId: SPOT, kind: "closed", onSite: true, deviceKey: deviceKey(newToken(), SPOT), now: NOW });
    const { code } = await createInvite(sql, 14, NOW);
    const joined = await join(sql, { code, nickname: nickname("虛構隱藏")!, now: NOW });
    if (typeof joined === "string") throw new Error(joined);
    const who = (await findIntroducer(sql, joined.token))!;
    await introduce(sql, { spotId: SPOT, introducerId: who.id, device: newToken(), answers: [["wifi", true]], tip: null, hours: undefined, onSite: true, now: new Date(NOW.getTime() + 60_000) });
    expect((await live()).issues).toEqual([]);
    await sql`update public.spot_introducers set hidden_at = now() where id = ${who.id}`;
    expect((await live()).issues).toHaveLength(1);
  });
});
