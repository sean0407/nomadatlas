/** 分享清單：只存雜湊值、只有建立者能刪除、停用的地點不出現。資料全部虛構。 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createList, deleteList, fetchList } from "@/server/lists";
import type { Sql } from "@/server/store";
import { newToken } from "@/server/tokens";
import { spotId } from "../fixtures/spots";
import { openTestDb, seedPlaces } from "./setup";

let sql: Sql;
beforeAll(async () => {
  sql = await openTestDb();
});
afterAll(() => sql.end());
beforeEach(() => seedPlaces(sql, 3));

describe("分享清單", () => {
  it("照原本順序打開；不存在的地點略過；全部不存在就不建立", async () => {
    const owner = newToken();
    const l = (await createList(sql, { title: "虛構清單", spotIds: [spotId(3), spotId(99), spotId(1)], owner }))!;
    expect(l.count).toBe(2);
    expect(await fetchList(sql, l.slug)).toMatchObject({ title: "虛構清單", spots: [{ id: spotId(3) }, { id: spotId(1) }] });
    await sql`update public.spots set active = false where id = ${spotId(3)}`;
    expect((await fetchList(sql, l.slug))!.spots.map((s) => s.id)).toEqual([spotId(1)]);
    expect(await createList(sql, { title: "空的", spotIds: [spotId(99)], owner })).toBeNull();
    expect((await sql`select count(*)::int as n from public.spot_lists`)[0]!.n).toBe(1);
  });

  it("別人不能刪；建立者刪除後連內容一起消失", async () => {
    const owner = newToken();
    const { slug } = (await createList(sql, { title: "虛構清單", spotIds: [spotId(1)], owner }))!;
    expect(await deleteList(sql, slug, newToken())).toBe("not_owner");
    expect(await deleteList(sql, slug, null)).toBe("not_owner");
    expect(await fetchList(sql, slug)).not.toBeNull();
    expect(await deleteList(sql, slug, owner)).toBe("deleted");
    expect(await fetchList(sql, slug)).toBeNull();
    expect(await deleteList(sql, slug, owner)).toBe("not_found");
    expect((await sql`select count(*)::int as n from public.spot_list_items`)[0]!.n).toBe(0);
  });

  it("同一個裝置的兩份清單，從資料庫看不出是同一人（審查補測）", async () => {
    const owner = newToken();
    const made = await Promise.all([1, 2].map((n) => createList(sql, { title: `虛構清單 ${n}`, spotIds: [spotId(n)], owner })));
    const hashes = (await sql<{ h: string }[]>`select owner_hash as h from public.spot_lists`).map((r) => r.h);
    expect(new Set(hashes).size).toBe(2);
    for (const l of made) expect(await deleteList(sql, l!.slug, owner)).toBe("deleted");
  });

  it("連結代號與建立者都不存原值；隱藏後打不開", async () => {
    const owner = newToken();
    const { slug } = (await createList(sql, { title: "虛構清單", spotIds: [spotId(1)], owner }))!;
    const dump = JSON.stringify(await sql`select * from public.spot_lists`);
    expect(dump).not.toContain(slug);
    expect(dump).not.toContain(owner);
    await sql`update public.spot_lists set hidden_at = now()`;
    expect(await fetchList(sql, slug)).toBeNull();
    expect(await fetchList(sql, "not-a-token")).toBeNull();
  });
});
