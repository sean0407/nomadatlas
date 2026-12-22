/** 地點清單寫進資料庫、結構套用與復原、備份與還原。地點全部虛構。 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createInvite, findIntroducer, introduce, join } from "@/server/introducers";
import { createList, fetchList } from "@/server/lists";
import { backup, migrate, pending, restore, rollback, TABLES, type Backup } from "@/server/maintenance";
import { fetchSpotLive, type Sql } from "@/server/store";
import { syncPlaces } from "@/server/sync";
import { newToken } from "@/server/tokens";
import { preparePlaces } from "@/spots/places";
import { nickname } from "@/spots/text";
import { fakeFeature, fakeSpaces, spotId } from "../fixtures/spots";
import { openTestDb, seedPlaces } from "./setup";

let sql: Sql;
beforeAll(async () => {
  sql = await openTestDb();
});
afterAll(() => sql.end());
beforeEach(() => seedPlaces(sql, 4));

const file = async (ns: number[], release = "2027-01-20.0", rename = "") => ({
  release, places: (await preparePlaces(ns.map((n) => fakeFeature(n, `虛構咖啡 ${n}${n === 1 ? rename : ""}`, (n - 1) * 300, 0)), fakeSpaces([]))).places,
});

describe("寫入地點清單", () => {
  it("重跑不重複；改名就更新、不見就停用、再出現就恢復，回報都還在", async () => {
    expect(await syncPlaces(sql, await file([1, 2, 3, 4]))).toEqual({ spots: 4, inserted: 0, updated: 0, deactivated: 0 });
    await sql`insert into public.spot_reports (spot_id, question, answer, on_site, device_key) values (${spotId(2)}, 'wifi', true, true, 'fake')`;
    expect(await syncPlaces(sql, await file([1, 3, 4], undefined, "（新名）"))).toEqual({ spots: 3, inserted: 0, updated: 1, deactivated: 1 });
    expect(await fetchSpotLive(sql, spotId(2), new Date())).toBeNull();
    expect(await syncPlaces(sql, await file([1, 2, 3, 4]))).toEqual({ spots: 4, inserted: 0, updated: 2, deactivated: 0 });
    expect((await fetchSpotLive(sql, spotId(2), new Date()))!.facts.wifi).toMatchObject({ status: "confirmed", yes: 1 });
  });
  it("地點少一半以上或完全沒有時停止，資料維持原狀", async () => {
    await expect(syncPlaces(sql, await file([1, 2]))).rejects.toThrow("維持原狀");
    await expect(syncPlaces(sql, { release: "x", places: [] })).rejects.toThrow("維持原狀");
    expect((await sql`select 1 from public.spots where active`).length).toBe(4);
    expect(await syncPlaces(sql, await file([1, 2]), { allowShrink: true })).toMatchObject({ deactivated: 2 });
  });
});

describe("備份與還原", () => {
  it("還原到空的資料庫後內容一樣，新的寫入編號不會撞到；已有資料時不還原", async () => {
    const { code } = await createInvite(sql, 14, new Date());
    const who = await join(sql, { code, nickname: nickname("虛構甲")!, now: new Date() });
    if (typeof who === "string") throw new Error(who);
    const p = (await findIntroducer(sql, who.token))!;
    await introduce(sql, { spotId: spotId(1), introducerId: p.id, device: newToken(), answers: [["wifi", true]], tip: "二樓靠窗", hours: { weekday: { open: "09:00", close: "18:00" }, weekend: "closed" }, onSite: true, now: new Date() });
    const list = (await createList(sql, { title: "虛構清單", spotIds: [spotId(2)], owner: newToken() }))!;
    const b = JSON.parse(JSON.stringify(await backup(sql, new Date()))) as Backup;
    await expect(restore(sql, b)).rejects.toThrow("已經有資料");

    const { feedback: _gone, ...some } = b.tables;
    expect(_gone).toEqual([]);

    await sql`truncate ${sql.unsafe(TABLES.map((t) => `public.${t}`).join(","))} restart identity cascade`;
    await expect(restore(sql, { ...b, tables: some })).rejects.toThrow("feedback");
    expect(await restore(sql, b)).toMatchObject({ spots: 4, spot_introducers: 1, spot_introductions: 1, spot_reports: 1, spot_lists: 1 });
    expect((await backup(sql, new Date())).tables).toEqual(b.tables);
    expect((await fetchList(sql, list.slug))!.spots).toHaveLength(1);
    expect((await findIntroducer(sql, who.token))!.id).toBe(p.id);
    expect((await createInvite(sql, 14, new Date())).id).toBeGreaterThan(1);
  });
  it("每一張資料表都在備份裡", async () => {
    const all = await sql<{ t: string }[]>`select tablename as t from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'`;
    expect(all.map((r) => r.t).sort()).toEqual([...TABLES].sort());
  });
});

describe("資料庫結構", () => {
  it("每一張表都開了列層級安全", async () => {
    const open = await sql`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`;
    expect(open.map((r) => r.relname)).toEqual([]);
  });
  it("重複套用沒有作用；復原後可以重新套用", async () => {
    expect(await migrate(sql)).toEqual([]);
    expect(await pending(sql)).toEqual([]);
    // 復原途中送進來的寫入：要嘛在備份裡，要嘛失敗，不能說存好了卻不見
    let late: Promise<string> | undefined;
    let kept: Backup | undefined;
    const name = await rollback(sql, async (b) => {
      kept = b;
      late = sql`insert into public.daily_counts (day, name, n) values ('2026-01-01', 'place', 1)`.then(() => "stored", () => "failed");
      await new Promise((r) => setTimeout(r, 300));
    }, new Date());
    expect(name).toBe("0001_init.sql");
    expect(kept?.migrations).toEqual(["0001_init.sql"]);
    expect(await late).toBe("failed");
    expect(await pending(sql)).toEqual(["0001_init.sql"]);
    expect((await sql`select 1 from pg_tables where schemaname = 'public' and tablename <> 'schema_migrations'`).length).toBe(0);
    expect(await migrate(sql)).toEqual(["0001_init.sql"]);
  });
});
