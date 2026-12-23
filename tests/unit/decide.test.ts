/** 直接給決定：會議時間、會議室、先工作再走過去，以及送到瀏覽器的資料格式。地點全部虛構。 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES, type Question } from "@/spots/config";
import { decide, leaveAt, minutesUntil, parseAt, type Ask } from "@/spots/decide";
import { baseRows, buildBase, buildChunks, packLive, unpack } from "@/spots/payload";
import { preparePlaces, type PlacesFile, type SpacesFile } from "@/spots/places";
import { walkMinutes } from "@/spots/rank";
import type { Fact } from "@/spots/trust";
import { NO_LIVE, type Paid, type SpotLite } from "@/spots/types";
import realSpaces from "../../data/spaces.json";
import { away, fakeFeature, fakeSpace, fakeSpaces, fakeStation, HERE, OPERATORS, spotId } from "../fixtures/spots";

const NOW = new Date("2026-12-22T04:00:00Z"); // 台北週二 12:00
const fact = (over: Partial<Fact> = {}): Fact => ({ status: "confirmed", answer: true, yes: 1, no: 0, onSite: true, last: NOW.toISOString(), old: false, ...over });
const cafe = (n: number, north: number, over: Partial<SpotLite> = {}): SpotLite => ({ ...NO_LIVE, id: spotId(n), name: `虛構 ${n}`, category: "cafe", district: "daan", ...away(north, 0), paid: null, ...over });
const room = (n: number, north: number, operator = "happ", paid: Partial<Paid> = {}): SpotLite => cafe(n, north, { category: "room", paid: { operator, room: true, seat: false, hours: null, ...paid } });
const run = (all: SpotLite[], ask: Partial<Ask> = {}, fromOrigin = true) =>
  decide({ places: all, all, origin: HERE, ask: { mode: "mix", needs: [], stay: 120, at: null, ...ask }, now: NOW, fromOrigin });
const show = (d: ReturnType<typeof run>) => d.options.map((o) => `${o.kind}:${Number(o.pick.spot.id.slice(-4))}${o.kind === "split" ? `>${Number(o.room.spot.id.slice(-4))}` : ""}`);

describe("會議時間", () => {
  it("格式", () => {
    expect(["15:00", "00:00", "23:59"].map(parseAt)).toEqual(["15:00", "00:00", "23:59"]);
    expect([null, "", "24:00", "9:00", "15:60", "15:00:00", "<b>"].map(parseAt)).toEqual([null, null, null, null, null, null, null]);
  });
  it("用台北時間算；剛過去的時間是 past，跨過午夜算明天凌晨", () => {
    expect(minutesUntil("15:00", NOW)).toBe(180);
    expect(minutesUntil("12:00", NOW)).toBe(0);
    expect(minutesUntil("11:59", NOW)).toBe("past");
    expect(minutesUntil("00:30", new Date("2026-12-22T15:00:00Z"))).toBe(90); // 台北 23:00
    // 今天稍後的時間，離現在超過 12 小時也算今天
    expect(minutesUntil("21:00", new Date("2026-12-22T00:30:00Z"))).toBe(750); // 台北 08:30
    expect(minutesUntil("23:30", new Date("2026-12-21T16:10:00Z"))).toBe(1400); // 台北 00:10
  });
  it("出發時間＝會議時間－走路－預留", () => {
    expect(leaveAt("15:00", 5)).toBe("14:45");
    expect(leaveAt("00:05", 5)).toBe("23:50");
  });
});

describe("工作，中間要開會", () => {
  it("三種做法各給一個：一個地方做完、先工作再走過去、整段租會議室", () => {
    const d = run([cafe(1, 100), cafe(2, 600, { facts: { calls: fact() } }), room(10, 400)], { at: "15:00" });
    expect(show(d).slice(0, 3)).toEqual(["one:2", "split:1>10", "room:10"]);
    const split = d.options[1]!;
    if (split.kind !== "split") throw new Error();
    expect(split.between).toBeCloseTo(300, -1);
    expect(split.leave).toBe(leaveAt("15:00", walkMinutes(300)));
  });
  it("沒有人說可以視訊、也沒有會議室時，說得出來，不硬湊", () => {
    const d = run([cafe(1, 100)], { at: "15:00" });
    expect(d).toEqual({ options: [], hasCalls: false, hasRooms: false, roomsClosed: false });
  });
  it.each<[string, Partial<Fact>]>([["過期", { status: "stale" }], ["說法不一", { status: "conflict", answer: null }], ["有人說不行", { answer: false }]])("%s的「可以視訊」不拿來推薦開會", (_n, f) => {
    expect(run([cafe(1, 100, { facts: { calls: fact(f) } })]).hasCalls).toBe(false);
  });
  it("時間不夠先去別的地方工作時，不推薦走兩個地方；沒填時間時仍然推薦，但不寫出發時間", () => {
    const all = [cafe(1, 100), room(10, 400)];
    const walks = walkMinutes(100) + walkMinutes(300) + RULES.meetingBufferMinutes;
    const at = (min: number) => `12:${String(min).padStart(2, "0")}`;
    expect(walks + RULES.splitMinMinutes).toBeLessThanOrEqual(60 + walks);
    const enough = walks + RULES.splitMinMinutes;
    const clock = (m: number) => (m < 60 ? at(m) : `13:${String(m - 60).padStart(2, "0")}`);
    expect(show(run(all, { at: clock(enough) }))).toContain("split:1>10");
    expect(show(run(all, { at: clock(enough - 1) }))).not.toContain("split:1>10");
    const free = run(all).options.find((o) => o.kind === "split");
    expect(free).toMatchObject({ leave: null });
  });
  it("會議室太遠就不建議走過去", () => {
    expect(show(run([cafe(1, 0), room(10, RULES.splitMaxMeters + 50)]))).toEqual(["room:10"]);
    expect(show(run([cafe(1, 0), room(10, RULES.splitMaxMeters - 50)]))).toEqual(["split:1>10", "room:10"]);
  });
  it("出發去開會前就打烊的地方不推薦；待得到出發時間的，不說它太早打烊", () => {
    const until = (close: string) => ({ hours: { weekday: { open: "08:00", close }, weekend: null } });
    const all = [cafe(1, 300, until("14:30")), cafe(2, 100, until("17:00")), room(10, 400)];
    expect(show(run(all, { at: "16:00" }))).toEqual(["split:2>10", "room:10"]);
    const short = run([cafe(1, 300, until("13:30")), room(10, 400)], { at: "13:30", stay: 120 }).options[0]!;
    expect(short).toMatchObject({ kind: "split", pick: { closesEarly: false } });
  });
  it("可以開視訊、但開會那時已經打烊的地方不推薦", () => {
    const shuts = cafe(1, 100, { facts: { calls: fact() }, hours: { weekday: { open: "08:00", close: "15:00" }, weekend: null } });
    expect(run([shuts], { at: "16:00" }).hasCalls).toBe(false);
    expect(run([shuts], { at: "14:00" }).hasCalls).toBe(true);
  });
  it("工作的地方只要開到出發時間（扣掉走路與預留），不必開到開會前 10 分鐘", () => {
    const until = (close: string) => cafe(1, 0, { hours: { weekday: { open: "08:00", close }, weekend: null } });
    const walk = walkMinutes(800);
    expect(walk).toBeGreaterThan(5);
    const leave = leaveAt("16:00", walk);
    expect(show(run([until(leave), room(10, 800)], { at: "16:00" }))).toEqual(["split:1>10", "room:10"]);
    expect(show(run([until("15:20"), room(10, 800)], { at: "16:00" }))).toEqual(["room:10"]);
  });
  it("分數最高的地方來不及時，換成下一個可行的，不會整個消失", () => {
    const shuts = cafe(1, 100, { facts: { outlets: fact() }, hours: { weekday: { open: "08:00", close: "13:00" }, weekend: null } });
    expect(show(run([shuts, cafe(2, 200), room(10, 400)], { at: "16:00", needs: ["outlets"] }))).toEqual(["split:2>10", "room:10"]);
  });
  it("邊工作邊等開會的地方，中途不能打烊；只要開會時不受影響", () => {
    const late = new Date("2026-12-22T15:00:00Z"); // 台北 23:00
    const all = [cafe(1, 100, { facts: { calls: fact() }, hours: { weekday: { open: "07:00", close: "23:30" }, weekend: null } })];
    const at = (mode: "mix" | "meet") => show(decide({ places: all, all, origin: HERE, ask: { mode, needs: [], stay: 120, at: "08:00" }, now: late, fromOrigin: true }));
    expect(at("mix")).toEqual([]);
    expect(at("meet")).toEqual(["calls:1"]);
  });
  it("整段時間都租的會議室，現在就要能訂；走過去開會的只看開會時間", () => {
    const pm = room(10, 400, "happ", { hours: { weekday: { open: "14:00", close: "20:00" }, weekend: null } });
    expect(show(run([cafe(1, 100), pm], { at: "16:00" }))).toEqual(["split:1>10"]);
    expect(show(run([cafe(1, 100), pm, room(11, 600)], { at: "16:00" }))).toEqual(["split:1>10", "room:11"]);
  });
  it("條件比較符合的地方優先，不會因為離會議室近就換成條件差的", () => {
    const needs: Question[] = ["outlets"];
    expect(show(run([cafe(1, 900, { facts: { outlets: fact() } }), cafe(2, 350), room(10, 400)], { needs }))[0]).toBe("split:1>10");
  });
});

describe("只要開會", () => {
  it("最近的會議室、有人說可以視訊的地方、另一家業者", () => {
    const d = run([room(10, 100), room(11, 200), room(12, 900, "justco"), cafe(1, 50, { facts: { calls: fact({ status: "mentioned", onSite: false }) } })], { mode: "meet" });
    expect(show(d)).toEqual(["meet:10", "calls:1", "meet:12", "meet:11"]);
    expect(d.options.map((o) => ("rank" in o ? o.rank : null))).toEqual(["nearest", null, "other", "more"]);
  });
  it("官網寫明那個時間不能訂的不列；沒寫時段的照樣列；不知道時間時現在不能訂的排後面", () => {
    const day = room(10, 100, "happ", { hours: { weekday: { open: "09:00", close: "14:00" }, weekend: null } });
    expect(show(run([day, room(11, 200)], { mode: "meet", at: "15:00" }))).toEqual(["meet:11"]);
    expect(show(run([day, room(11, 200)], { mode: "meet", at: "13:00" }))).toEqual(["meet:10", "meet:11"]);
    const night = room(12, 50, "happ", { hours: { weekday: { open: "18:00", close: "22:00" }, weekend: null } });
    expect(show(run([night, room(11, 200)], { mode: "meet" }))).toEqual(["meet:11", "meet:12"]);
  });
  it("可以開視訊的地方看開會那時有沒有開，不是看現在", () => {
    const evening = cafe(1, 100, { facts: { calls: fact() }, hours: { weekday: { open: "15:00", close: "22:00" }, weekend: null } });
    expect(show(run([evening], { mode: "meet", at: "16:00" }))).toEqual(["calls:1"]);
    expect(show(run([evening], { mode: "meet" }))).toEqual([]);
  });
  it("附近有會議室、只是那個時間都不能訂時，說得出差別", () => {
    const day = room(10, 100, "happ", { hours: { weekday: { open: "09:00", close: "14:00" }, weekend: null } });
    expect(run([day], { mode: "meet", at: "20:00" })).toMatchObject({ hasRooms: false, roomsClosed: true });
    expect(run([], { mode: "meet", at: "20:00" })).toMatchObject({ hasRooms: false, roomsClosed: false });
  });
  it("兩個人在現場回報歇業，就排到最後；一個人回報不影響順序", () => {
    const flagged = (n: number) => ({ ...room(10, 100), issues: [{ kind: "closed" as const, n, last: NOW.toISOString() }] });
    expect(show(run([flagged(2), room(11, 200)], { mode: "meet" }))).toEqual(["meet:11", "meet:10"]);
    expect(show(run([flagged(1), room(11, 200)], { mode: "meet" }))).toEqual(["meet:10", "meet:11"]);
  });
});

it("坐下來工作時不推薦純會議室；付費座位可以", () => {
  const seat = cafe(3, 50, { category: "coworking", paid: { operator: "justco", room: true, seat: true, hours: null } });
  expect(show(run([room(10, 10), seat, cafe(1, 100)], { mode: "work" }))).toEqual(["work:3", "work:1"]);
});

describe("送到瀏覽器的資料", () => {
  const spaces = fakeSpaces([fakeSpace(10, "happ", "虛構小屋 大安", "Fictional Huts Daan", { hours: { weekday: { open: "09:00", close: "18:00" }, weekend: "closed" } })]);
  const features = [fakeFeature(1, "虛構咖啡", 100, 0), fakeFeature(10, "隨便的名稱", 200, 0), fakeStation(20, "捷運大安站", 50, 0), fakeStation(21, "大安捷運站", 60, 0)];
  const make = async () => ({ release: "test", downloadedAt: "2026-12-23", ...(await preparePlaces(features, spaces)) });

  it("付費空間用人工查證的名稱、地址與時段，位置用 Overture 的", async () => {
    const data = unpack(JSON.parse(JSON.stringify(buildBase(await make(), OPERATORS))), null);
    const s = data.spots.find((x) => x.id === spotId(10))!;
    expect(s).toMatchObject({ name: "虛構小屋 大安", nameEn: "Fictional Huts Daan", category: "room", paid: { operator: "happ", room: true, seat: false, hours: { weekend: "closed" } } });
    expect(s.lat).toBeCloseTo(away(200, 0).lat, 4);
    expect(data.landmarks.map((m) => m.zh)).toEqual(["大安"]);
    expect(data.spots.find((x) => x.id === spotId(1))).toMatchObject({ paid: null, facts: {}, hours: null, issues: [] });
  });
  it("回報內容合併進清單；隱藏的地點不出現", async () => {
    const b = buildBase(await make(), OPERATORS);
    const hours = { weekday: { open: "08:00", close: "20:00" }, weekend: null };
    const live = packLive([{ id: spotId(1), facts: { wifi: fact() }, hours, hoursFrom: { onSite: true, at: NOW.toISOString() }, introduced: true, issues: [{ kind: "closed", n: 1, last: NOW.toISOString() }] }], [spotId(10)]);
    const { spots } = unpack(b, JSON.parse(JSON.stringify(live)));
    expect(spots).toHaveLength(1);
    expect(spots[0]).toMatchObject({ facts: { wifi: { status: "confirmed" } }, hours, hoursFrom: { onSite: true }, introduced: true, issues: [{ kind: "closed" }] });
  });
  it("打包再還原，正式清單的每一筆都一樣", async () => {
    const file = JSON.parse(readFileSync("data/places.json", "utf8")) as PlacesFile;
    const rows = baseRows(JSON.parse(JSON.stringify(buildBase(file, OPERATORS))));
    expect(rows.length).toBeGreaterThan(1000);
    expect(rows).toEqual(file.places.map((p) => ({ id: p.id, name: p.name, category: p.category, district: p.district, lat: Math.round(p.lat * 1e5) / 1e5, lon: Math.round(p.lon * 1e5) / 1e5 })));
  });
  it("地址檔依 id 第一個字元分開", async () => {
    const c = buildChunks(await make());
    expect(Object.keys(c)).toHaveLength(16);
    expect(c["0"]!.p[spotId(10)]).toEqual(["虛構小屋 大安", "大安區虛構路 10 號 3 樓", expect.any(Array), "Fictional Huts Daan"]);
  });
  it("Overture 沒有這個付費空間的位置時說得出來", async () => {
    expect((await preparePlaces(features.slice(0, 1), spaces)).missing).toEqual([spotId(10)]);
  });
  it("正式的付費空間清單格式正確", async () => {
    await expect(preparePlaces([], realSpaces as SpacesFile)).resolves.toMatchObject({ places: [] });
  });
});
