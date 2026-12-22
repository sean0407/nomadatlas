/** 找地方工作：篩選、可信度邊界、營業時間、排序、理由。所有店家與回報都是虛構的。 */
import { describe, expect, it } from "vitest";
import { en as spotsEn } from "@/i18n/en";
import { zhTw as spotsZhTw } from "@/i18n/zh-tw";
import { DISTRICTS, RULES } from "@/spots/config";
import { openState, parseHours } from "@/spots/hours";
import { candidates, isOutside, resolveNear } from "@/spots/origin";
import { dedupe, stationName, toLandmarks, toSpot, type OvertureFeature, type SpotRow } from "@/spots/overture";
import { effectiveNeeds, needScore, rankSpots, walkMinutes } from "@/spots/rank";
import { reasonFor } from "@/spots/reason";
import { factFor, factsFor, type Fact, type Report } from "@/spots/trust";
import type { SpotLite } from "@/spots/types";

const NOW = new Date("2026-12-22T04:00:00Z"); // 台北週二 12:00
const DAY = 86_400_000;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function feature(over: Partial<OvertureFeature["properties"]> = {}, id = uuid(1), at: [number, number] = [121.54, 25.03]): OvertureFeature {
  return {
    id, geometry: { type: "Point", coordinates: at },
    properties: {
      confidence: 0.9, names: { primary: "虛構測試咖啡" }, taxonomy: { primary: "coffee_shop" },
      addresses: [{ freeform: "虛構路 1 號", locality: "台北市", postcode: "106", country: "TW" }],
      sources: [{ dataset: "meta", license: "CDLA-Permissive-2.0" }], ...over,
    },
  };
}

describe("Overture 篩選", () => {
  it("合格的地點只留需要的欄位", () => {
    const r = toSpot({ ...feature(), properties: { ...feature().properties, phones: ["+886200000000"], emails: ["fake@example.com"] } as never });
    expect(r).toEqual({
      id: uuid(1), name: "虛構測試咖啡", category: "cafe", district: "daan", address: "虛構路 1 號", lat: 25.03, lon: 121.54,
      confidence: 0.9, operatingStatus: null, sources: [{ dataset: "meta", licence: "CDLA-Permissive-2.0" }],
    });
  });

  it.each([
    ["類別不對", { taxonomy: { primary: "restaurant" } }, "category"],
    ["沒有授權", { sources: [{ dataset: "meta", license: null }] }, "licence"],
    ["其中一個來源的授權不在清單", { sources: [{ dataset: "meta", license: "CDLA-Permissive-2.0" }, { dataset: "x", license: "ODbL-1.0" }] }, "licence"],
    ["沒有來源", { sources: [] }, "licence"],
    ["已歇業", { operating_status: "permanently_closed" }, "closed"],
    ["可信度太低", { confidence: 0.69 }, "low_confidence"],
    ["可信度缺值", { confidence: null }, "low_confidence"],
    ["新北市", { addresses: [{ freeform: "虛構路 1 號", locality: "新北市", postcode: "231" }] }, "not_taipei"],
    ["沒有地址", { addresses: null }, "not_taipei"],
    ["手搖飲", { names: { primary: "珍煮丹 coffee" } }, "takeaway"],
    ["名稱看不出是咖啡店", { names: { primary: "某某商行" } }, "unclear_kind"],
    ["設備商", { names: { primary: "虛構咖啡機有限公司" } }, "business"],
    ["學校圖書館", { taxonomy: { primary: "library" }, names: { primary: "虛構國小圖書館" } }, "not_public"],
    ["沒有名稱", { names: { primary: " \u200b " } }, "bad_data"],
  ])("%s 不收", (_n, over, why) => {
    expect(toSpot(feature(over as never))).toBe(why);
  });

  it("剛好 0.7 的可信度要收", () => expect(toSpot(feature({ confidence: 0.7 }))).toMatchObject({ category: "cafe" }));

  it("同名又很近的只留一筆；同名但很遠的分店都留", () => {
    const row = (id: number, name: string, lat: number, confidence = 0.8) => ({ ...(toSpot(feature({ names: { primary: name }, confidence }, uuid(id), [121.54, lat])) as SpotRow) });
    const { kept, dropped } = dedupe([row(1, "虛構咖啡 一店", 25.03), row(2, "虛構咖啡", 25.0302, 0.95), row(3, "虛構咖啡", 25.05)]);
    expect(kept.map((k) => k.id).sort()).toEqual([uuid(2), uuid(3)]);
    expect(dropped).toBe(1);
  });

  it("捷運站：長站名優先；單一筆或位置互相矛盾的不採用", () => {
    const st = (name: string, at: [number, number], id: number) => feature({ names: { primary: name }, taxonomy: { primary: "train_station" } }, uuid(id), at);
    expect(stationName(st("捷運中山國小站", [0, 0], 1))?.zh).toBe("中山國小");
    expect(stationName(st("捷運中山站", [0, 0], 1))?.zh).toBe("中山");
    expect(stationName(st("機場捷運站", [0, 0], 1))).toBeNull();
    expect(stationName(st("中山北路公車站", [0, 0], 1))).toBeNull();
    const marks = toLandmarks([
      st("捷運中山站", [121.5202, 25.0526], 1), st("中山捷運站", [121.5204, 25.0527], 2),
      st("捷運北投站", [121.55, 25.02], 3), // 只有一筆
      st("捷運公館站", [121.53, 25.01], 4), st("公館捷運站", [121.56, 25.06], 5), // 差很遠
    ]);
    expect(marks.map((m) => m.zh)).toEqual(["中山"]);
  });
});

describe("可信度", () => {
  const r = (over: Partial<Report> = {}): Report => ({ question: "outlets", answer: true, onSite: true, at: NOW, ...over });
  const ago = (days: number, ms = 0) => new Date(NOW.getTime() - days * DAY - ms);

  it("沒有人回報 → 沒有這一項", () => {
    expect(factFor([], NOW)).toBeUndefined();
    expect(factsFor([], NOW)).toEqual({});
  });
  it("現場回報 → 已確認；非現場 → 有人提到", () => {
    expect(factFor([r(), r()], NOW)).toMatchObject({ status: "confirmed", answer: true, yes: 2, no: 0 });
    expect(factFor([r({ onSite: false })], NOW)).toMatchObject({ status: "mentioned", answer: true, yes: 1 });
  });
  it("剛好 90 天還不算舊，多 1 毫秒就是資料較舊", () => {
    expect(factFor([r({ at: ago(90) })], NOW)!.status).toBe("confirmed");
    expect(factFor([r({ at: ago(90, 1) })], NOW)!.status).toBe("stale");
    expect(factFor([r({ at: ago(90), onSite: false })], NOW)!.status).toBe("mentioned");
    expect(factFor([r({ at: ago(90, 1), onSite: false })], NOW)).toMatchObject({ status: "stale", onSite: false });
  });
  it("同一層裡有人說有、有人說沒有 → 說法不一，不選邊", () => {
    expect(factFor([r(), r(), r({ answer: false })], NOW)).toMatchObject({ status: "conflict", answer: null, yes: 2, no: 1, old: false });
    expect(factFor([r({ at: ago(100) }), r({ answer: false, at: ago(120) })], NOW)).toMatchObject({ status: "conflict", old: true });
  });
  it("有現場回報時不受非現場說法影響；有新回報時不看過期的", () => {
    expect(factFor([r(), r({ answer: false, onSite: false })], NOW)).toMatchObject({ status: "confirmed", answer: true, yes: 1, no: 0 });
    expect(factFor([r(), r({ answer: false, at: ago(200) })], NOW)).toMatchObject({ status: "confirmed", yes: 1, no: 0 });
  });
  it("現場回報都過期、最近只有人提到 → 看最近的，不被舊的現場回報蓋掉", () => {
    const seen = [r({ answer: false, at: ago(200) }), ...[1, 2, 3].map((d) => r({ onSite: false, at: ago(d) }))];
    expect(factFor(seen, NOW)).toMatchObject({ status: "mentioned", answer: true, yes: 3, no: 0, onSite: false });
  });
});

describe("營業時間（台北時間）", () => {
  const day = { open: "09:00", close: "18:00" };
  const at = (s: string) => new Date(`2026-12-${s}+08:00`);
  it("開門那一分鐘算營業，打烊那一分鐘不算", () => {
    const h = { weekday: day, weekend: null };
    expect(openState(h, at("22T08:59:00")).state).toBe("closed");
    expect(openState(h, at("22T09:00:00"))).toEqual({ state: "open", minutesLeft: 540, close: "18:00" });
    expect(openState(h, at("22T17:59:00"))).toMatchObject({ state: "open", minutesLeft: 1 });
    expect(openState(h, at("22T18:00:00")).state).toBe("closed");
    expect(openState(h, at("26T12:00:00")).state).toBe("unknown"); // 週六沒填
    expect(openState(null, NOW).state).toBe("unknown");
  });
  it("開到隔天凌晨：週五晚上到週六凌晨仍算平日那一段", () => {
    const h = { weekday: { open: "18:00", close: "02:00" }, weekend: "closed" as const };
    expect(openState(h, at("26T01:59:00"))).toMatchObject({ state: "open", minutesLeft: 1 });
    expect(openState(h, at("26T02:00:00")).state).toBe("closed");
  });
  it("格式驗證", () => {
    expect(parseHours({ weekday: day, weekend: "closed" })).toEqual({ weekday: day, weekend: "closed" });
    expect(parseHours({ weekday: null })).toBeNull();
    for (const bad of [{ weekday: { open: "9:00", close: "18:00" } }, { weekday: { open: "25:00", close: "18:00" } }, { weekday: { open: "09:00", close: "09:00" } }, { weekday: "<b>" }, "x"]) {
      expect(parseHours(bad)).toBeUndefined();
    }
  });
});

const fact = (over: Partial<Fact> = {}): Fact => ({ status: "confirmed", answer: true, yes: 1, no: 0, onSite: true, last: NOW.toISOString(), old: false, ...over });
/** 往北 meters 公尺的虛構地點 */
const spot = (n: number, meters: number, over: Partial<SpotLite> = {}): SpotLite => ({
  id: uuid(n), name: `虛構咖啡 ${n}`, category: "cafe", district: "daan", lat: 25.03 + meters / 111_195, lon: 121.54, facts: {}, hours: null, hoursFrom: null, introduced: false, paid: null, issues: [], ...over,
});
const HERE = { lat: 25.03, lon: 121.54 };
const order = (spots: SpotLite[], needs: Parameters<typeof rankSpots>[2] = ["outlets"], stay: 60 | 120 | 240 = 120) => rankSpots(spots, HERE, needs, stay, NOW).map((p) => Number(p.spot.id.slice(-3)));

describe("推薦排序", () => {
  it("符合且已確認 > 有人提到 > 資料較舊 > 沒人確認 > 不符合", () => {
    expect(order([
      spot(5, 50, { facts: { outlets: fact({ answer: false }) } }),
      spot(4, 100),
      spot(3, 400, { facts: { outlets: fact({ status: "stale" }) } }),
      spot(2, 600, { facts: { outlets: fact({ status: "mentioned", onSite: false }) } }),
      spot(1, 900, { facts: { outlets: fact() } }),
    ])).toEqual([1, 2, 3, 4, 5]);
  });
  it("完全沒有確認資料時就是由近到遠", () => {
    expect(order([spot(3, 900), spot(1, 100), spot(2, 500)])).toEqual([1, 2, 3]);
  });
  it("範圍內先比條件再比距離：1.2 公里前後不是分界", () => {
    expect(order([spot(2, 1199), spot(3, 1190), spot(4, 1180), spot(1, 1201, { facts: { outlets: fact() } })])).toEqual([1, 4, 3, 2]);
    const edge = RULES.searchRadii[0];
    expect(order([spot(2, 50), spot(1, edge - 1, { facts: { outlets: fact() } })])).toEqual([1, 2]);
    expect(order([spot(1, 50), spot(2, edge + 1, { facts: { outlets: fact() } })])).toEqual([1, 2]);
  });
  it("很遠的完美地點不會排在步行範圍前面", () => {
    expect(order([spot(1, 1000), spot(2, 3000, { facts: { outlets: fact() } })])).toEqual([1, 2]);
  });
  it("一樣近時，最近確認過的在前面", () => {
    const old = fact({ last: new Date(NOW.getTime() - 60 * DAY).toISOString() });
    expect(order([spot(2, 210, { facts: { outlets: old } }), spot(1, 390, { facts: { outlets: fact() } })])).toEqual([1, 2]);
  });
  it("已知沒營業的排最後；待不滿的排在能待滿的後面", () => {
    const h = (close: string) => ({ weekday: { open: "09:00", close }, weekend: null });
    expect(order([spot(3, 50, { hours: h("10:00") }), spot(2, 100, { hours: h("13:00") }), spot(1, 150, { hours: h("20:00") })], [])).toEqual([1, 2, 3]);
  });
  it("待半天會自動考慮可以久坐；說法不一當成沒人確認", () => {
    expect(effectiveNeeds(["wifi"], 240)).toEqual(["wifi", "long_stay"]);
    expect(effectiveNeeds(["wifi"], 120)).toEqual(["wifi"]);
    expect(needScore(fact({ status: "conflict", answer: null }))).toBe(needScore(undefined));
  });
  it("步行時間至少 1 分鐘，並用設定換算", () => {
    expect(walkMinutes(5)).toBe(1);
    expect(walkMinutes(800)).toBe(Math.round((800 * RULES.walkDetour) / RULES.walkMetersPerMinute));
  });
  it("理由只說資料支持的話", () => {
    expect(reasonFor(spot(1, 0), ["outlets"], false)).toEqual({ kind: "nearest" });
    expect(reasonFor(spot(1, 0), [], true)).toEqual({ kind: "district" });
    expect(reasonFor(spot(1, 0, { facts: { outlets: fact() } }), ["outlets", "wifi"], false)).toEqual({ kind: "some", confirmed: 1, n: 2 });
    expect(reasonFor(spot(1, 0, { facts: { outlets: fact() } }), ["outlets"], false)).toEqual({ kind: "all", n: 1 });
    expect(reasonFor(spot(1, 0, { facts: { outlets: fact({ status: "stale" }) } }), ["outlets"], false)).toEqual({ kind: "nearest" });
    expect(reasonFor(spot(1, 0, { facts: { outlets: fact({ answer: false }), wifi: fact() } }), ["outlets", "wifi"], false)).toEqual({ kind: "mismatch" });
  });
});

describe("出發點", () => {
  const hours = { hours: { weekday: { open: "09:00", close: "18:00" }, weekend: null }, hoursFrom: { onSite: false, at: NOW.toISOString() } };
  const data = { spots: [spot(1, 0, { facts: { wifi: fact() }, introduced: true, ...hours }), spot(2, 100, { district: "xinyi" as const })], landmarks: [{ id: "mrt-test", zh: "測試", en: "Test", lat: 25, lon: 121.5 }], operators: {} };
  it("網址寫 me 但沒有位置時要重新問，不猜", () => {
    expect(resolveNear("me", data, null)).toBeNull();
    expect(resolveNear("mrt-test", data, null)).toMatchObject({ kind: "station" });
    expect(resolveNear("nowhere", data, null)).toBeNull();
    const d = resolveNear("xinyi", data, null)!;
    expect(candidates(d, data).map((s) => s.id)).toEqual([uuid(2)]);
  });
  it("不在台北時說得出來", () => {
    expect(isOutside({ lat: 22.6, lon: 120.3 }, data)).toBe(true);
    expect(isOutside(HERE, data)).toBe(false);
  });
});

describe("去重與車站來源：審查補測", () => {
  const row = (n: number, confidence: number): SpotRow => ({ ...(toSpot(feature({ confidence }, uuid(n))) as SpotRow) });
  it("重複的兩筆優先留資料庫已有的，可信度變動不會換掉它", () => {
    expect(dedupe([row(1, 0.8), row(2, 0.95)]).kept.map((x) => x.id)).toEqual([uuid(2)]);
    expect(dedupe([row(1, 0.8), row(2, 0.95)], new Set([uuid(1)])).kept.map((x) => x.id)).toEqual([uuid(1)]);
  });
  it("車站位置記得用了哪些原始來源與授權，不重複", () => {
    const st = (n: number, dataset: string) => feature({ names: { primary: "捷運大安站" }, sources: [{ dataset, license: "CDLA-Permissive-2.0" }] }, uuid(n));
    expect(toLandmarks([st(1, "meta"), st(2, "meta"), st(3, "Microsoft")])[0]!.sources).toEqual([
      { dataset: "meta", licence: "CDLA-Permissive-2.0" }, { dataset: "Microsoft", licence: "CDLA-Permissive-2.0" },
    ]);
  });
});

describe("文案", () => {
  const keys = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
  it("中英文的鍵一致，而且都不是空字串", () => {
    expect(keys(spotsZhTw).sort()).toEqual(keys(spotsEn).sort());
    const empty = (o: object): boolean => Object.values(o).some((v) => (v && typeof v === "object" ? empty(v) : v === ""));
    expect(empty(spotsEn) || empty(spotsZhTw)).toBe(false);
  });
  it("介紹過不等於在那裡工作過：理由只說有人介紹", () => {
    expect(spotsZhTw.results.why.introduced).not.toContain("工作過");
    expect(spotsEn.results.why.introduced).not.toMatch(/work/i);
  });
  it("說法不一與較舊都列出人數與最近日期", () => {
    for (const t of [spotsEn, spotsZhTw]) {
      expect(t.detail.conflict(2, 1, "D")).toMatch(/2.*1.*D/);
      expect(t.detail.staleConfirmed(3, "D", 90)).toMatch(/3.*D.*90/);
      expect(t.detail.staleMentioned(3, "D", 90)).toMatch(/3.*D.*90/);
    }
  });
  it("12 個行政區", () => expect(DISTRICTS).toHaveLength(12));
});
