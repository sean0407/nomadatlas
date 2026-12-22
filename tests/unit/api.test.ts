/** API 的防護：現場判斷邊界、同源、大小、格式、頻率、cookie、錯誤不洩漏內容；以及正式設定檔。 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetLive, handleApi } from "@/server/api";
import { feedbackText, isCounted } from "@/server/feedback";
import { SECURITY_HEADERS } from "@/server/headers";
import { cookie, device, DEVICE_COOKIE, network, readCookie, sameOrigin, type Limit } from "@/server/http";
import type { Sql } from "@/server/store";
import { hashToken, isToken, newToken } from "@/server/tokens";
import { pickLocale } from "@/i18n/locales";
import { isOnSite, parsePosition } from "@/spots/onsite";
import { spotId } from "../fixtures/spots";

const SPOT = { lat: 25.0418, lon: 121.5436 };
/** 往北 meters 公尺（用和程式一樣的地球半徑 6371 公里換算） */
const north = (meters: number, accuracy = 10) => ({ lat: SPOT.lat + (meters / 6_371_000) * (180 / Math.PI), lon: SPOT.lon, accuracy });

describe("現場判斷", () => {
  it("150 公尺內算在現場，超過就不算", () => {
    expect(isOnSite(SPOT, north(0))).toBe(true);
    expect(isOnSite(SPOT, north(149.9))).toBe(true);
    expect(isOnSite(SPOT, north(150.1))).toBe(false);
  });
  it("精確度剛好 150 公尺可以，更差就不算；沒有位置不算", () => {
    expect(isOnSite(SPOT, north(10, 150))).toBe(true);
    expect(isOnSite(SPOT, north(10, 150.1))).toBe(false);
    expect(isOnSite(SPOT, null)).toBe(false);
  });
  it("位置格式", () => {
    expect(parsePosition(undefined)).toBeNull();
    expect(parsePosition(null)).toBeNull();
    expect(parsePosition({ lat: 25, lon: 121, accuracy: 5, extra: 1 })).toEqual({ lat: 25, lon: 121, accuracy: 5 });
    for (const bad of [{ lat: "25", lon: 121, accuracy: 5 }, { lat: 91, lon: 0, accuracy: 5 }, { lat: 25, lon: 121 }, { lat: 25, lon: 121, accuracy: -1 }, { lat: NaN, lon: 1, accuracy: 1 }, 5]) {
      expect(parsePosition(bad)).toBeUndefined();
    }
  });
});

const ORIGIN = "https://nomadatlas.example";
const request = (path: string, method = "GET", over: { headers?: Record<string, string>; body?: string } = {}) =>
  new Request(ORIGIN + path, { method, headers: { origin: ORIGIN, ...(method === "POST" ? { "content-type": "application/json" } : {}), ...over.headers }, ...(method === "POST" ? { body: over.body ?? "{}" } : {}) });
/** 沒有資料庫：碰到資料庫就丟出帶有代碼的錯誤 */
const noDb = vi.fn((): Sql => { throw Object.assign(new Error("insert failed at 25.0418,121.5436 token abc"), { code: "23505" }); });
const call = (req: Request, limited: (k: Limit) => boolean = () => false) => handleApi(req, { now: new Date(), sql: noDb, limited: async (k) => limited(k) });
const REPORT = `/api/spots/${spotId(1)}/reports`;
const valid = JSON.stringify({ answers: { wifi: true }, position: north(1) });
afterEach(() => {
  noDb.mockClear();
  vi.restoreAllMocks();
});

describe("API 外殼", () => {
  it.each<[string, Request, number, string]>([
    ["別的網站送來", request(REPORT, "POST", { body: valid, headers: { origin: "https://evil.example" } }), 403, "cross_site"],
    ["Origin 是 null", request(REPORT, "POST", { body: valid, headers: { origin: "null" } }), 403, "cross_site"],
    ["別的網站要求刪除", request("/api/me", "DELETE", { headers: { origin: "https://evil.example" } }), 403, "cross_site"],
    ["不是 JSON", request(REPORT, "POST", { body: valid, headers: { "content-type": "text/plain" } }), 415, "json_only"],
    ["太大", request(REPORT, "POST", { body: JSON.stringify({ x: "a".repeat(9000) }) }), 413, "too_large"],
    ["JSON 壞掉", request(REPORT, "POST", { body: "{" }), 400, "bad_input"],
    ["不是物件", request(REPORT, "POST", { body: "[1]" }), 400, "bad_input"],
    ["沒有這個網址", request("/api/nothing"), 404, "not_found"],
    ["方法不對", request("/api/me", "POST"), 405, "method"],
  ])("%s → 擋下，不碰資料庫", async (_n, req, status, error) => {
    const res = await call(req);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(noDb).not.toHaveBeenCalled();
  });
  it.each<[string, unknown]>([
    ["沒有回答", {}], ["空的回答", { answers: {} }], ["不存在的題目", { answers: { "drop table": true } }], ["回答不是是或否", { answers: { wifi: "<script>" } }],
    ["是陣列", { answers: [["wifi", true]] }], ["位置壞掉", { answers: { wifi: true }, position: { lat: 999, lon: 0, accuracy: 1 } }],
  ])("回報：%s → 400", async (_n, body) => {
    expect((await call(request(REPORT, "POST", { body: JSON.stringify(body) }))).status).toBe(400);
    expect(noDb).not.toHaveBeenCalled();
  });
  it("超過頻率回 429；讀取、寫入、邀請、次數分開算", async () => {
    const asked: Limit[] = [];
    const over = (k: Limit) => (asked.push(k), true);
    for (const r of [request("/api/spots"), request(REPORT, "POST", { body: valid }), request("/api/join", "POST"), request("/api/count", "POST")]) expect((await call(r, over)).status).toBe(429);
    expect(asked).toEqual(["read", "write", "join", "count"]);
    expect(noDb).not.toHaveBeenCalled();
  });
  it("出錯時只記代碼，回應與記錄都沒有座標或權杖；讀取失敗是 503", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await call(request(REPORT, "POST", { body: valid }));
    expect(res.status).toBe(500);
    const out = JSON.stringify(log.mock.calls) + (await res.text());
    expect(out).toContain("23505");
    expect(out).not.toMatch(/25\.04|121\.54|token abc/);
    expect((await call(request("/api/spots"))).status).toBe(503);
  });
  it("健康檢查不叫醒資料庫，帶參數也一樣", async () => {
    expect(await (await call(request("/api/health?db=1"))).json()).toEqual({ ok: true });
    expect(noDb).not.toHaveBeenCalled();
  });
});

describe("省著用免費資料庫", () => {
  const counting = () => {
    let n = 0;
    const query = () => Object.assign(Promise.resolve([]), {});
    const sql = Object.assign(() => (n++, query()), { unsafe: () => "" }) as unknown as Sql;
    return { sql: () => sql, queries: () => n };
  };
  it("重新整理超過次數時，改給共用的版本，不再查詢", async () => {
    forgetLive();
    const db = counting();
    const get = (over: boolean) => handleApi(request("/api/spots?fresh=1"), { now: new Date(), sql: db.sql, limited: async (k) => k === "fresh" && over });
    expect((await get(false)).status).toBe(200);
    const once = db.queries();
    expect(once).toBeGreaterThan(0);
    expect((await get(true)).status).toBe(200);
    expect(db.queries()).toBe(once);
    await get(false);
    expect(db.queries()).toBe(once * 2);
    forgetLive();
  });
  it("同一個 IPv6 網路算同一個來源", () => {
    expect(network("203.0.113.7")).toBe("203.0.113.7");
    expect(network("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2");
    expect(network("2001:0DB8:0001:0002:bbbb:0:0:9")).toBe("2001:db8:1:2");
    expect(network("2001:db8::1")).toBe("2001:db8:0:0");
    expect(network("::1")).toBe("0:0:0:0");
    expect(network("::ffff:203.0.113.7")).toBe("203.0.113.7");
    expect(network("0:0:0:0:0:FFFF:203.0.113.7")).toBe("203.0.113.7");
  });
});

describe("介紹的內容格式不對：拒絕，不當成清除", () => {
  it.each([{ tip: false }, { tip: 0 }, { hours: [] }, { hours: { unexpected: true } }, { hours: "x" }])("%j", async (x) => {
    const res = await call(request(`/api/spots/${spotId(1)}/introduction`, "POST", { body: JSON.stringify({ answers: { wifi: true }, ...x }) }));
    expect(res.status).toBe(400);
    expect(noDb).not.toHaveBeenCalled();
  });
});

it("同源檢查：協定不同、同站不同源都不行；不是瀏覽器的沒有標頭", () => {
  const from = (headers: Record<string, string>) => sameOrigin(new Request(`${ORIGIN}/api/me`, { method: "DELETE", headers }));
  expect(from({ origin: ORIGIN })).toBe(true);
  expect(from({ origin: ORIGIN.replace("https", "http") })).toBe(false);
  expect(from({ "sec-fetch-site": "same-site" })).toBe(false);
  expect(from({ "sec-fetch-site": "same-origin" })).toBe(true);
  expect(from({})).toBe(true);
});

describe("權杖與 cookie", () => {
  it("第一次寫入才建立裝置權杖；格式不對的 cookie 不採用", () => {
    const first = device(request("/api/x"));
    expect(isToken(first.token)).toBe(true);
    expect(first.setCookie).toMatch(/^spots_device=[\w-]{43}; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax; Secure$/);
    expect(device(request("/api/x", "GET", { headers: { cookie: `a=1; ${DEVICE_COOKIE}=${first.token}` } }))).toEqual({ token: first.token, setCookie: null });
    expect(readCookie(request("/api/x", "GET", { headers: { cookie: `${DEVICE_COOKIE}=short` } }), DEVICE_COOKIE)).toBeNull();
  });
  it("只有本機可以不加 Secure", () => {
    expect(cookie(new Request("http://localhost:8787/"), "x", "y")).not.toContain("Secure");
    expect(cookie(new Request("http://localhost.evil.example/"), "x", "y")).toContain("; Secure");
  });
  it("同一個權杖在不同用途下的雜湊值不同", () => {
    const t = newToken();
    expect(new Set([hashToken("device", t), hashToken("list-owner", t), hashToken("introducer", t)]).size).toBe(3);
  });
});

describe("意見與使用次數", () => {
  it("意見清掉隱形字元、保留換行、限制長度", () => {
    expect(feedbackText("  第一行\r\n第二行\u202e \u0007 ")).toBe("第一行\n第二行");
    expect(feedbackText("字".repeat(500))).toHaveLength(500);
    for (const bad of ["字".repeat(501), "", "  ", 5, null]) expect(feedbackText(bad)).toBeNull();
  });
  it("只收清單裡的動作", () => {
    for (const ok of ["find_work", "find_mix", "find_meet", "place", "report", "save", "share", "book_happ"]) expect(isCounted(ok), ok).toBe(true);
    for (const bad of ["find_x", "book_nobody", "", "__proto__", 1]) expect(isCounted(bad)).toBe(false);
  });
});

describe("正式設定", () => {
  const wrangler = readFileSync("wrangler.jsonc", "utf8");
  it("沒有打開測試模式，也不記錄每次請求", () => {
    expect(wrangler).not.toContain("TEST_MODE");
    expect(wrangler).toContain('"invocation_logs": false');
  });
  it("設定檔裡的連線字串只有本機測試用的", () => {
    expect(wrangler.match(/postgres(?:ql)?:\/\/[^"]+/g)).toEqual(["postgresql://postgres:postgres@127.0.0.1:5432/nomadatlas_test"]);
  });
  it("安全標頭：不能被嵌入、只連自己的網站", () => {
    const csp = SECURITY_HEADERS["Content-Security-Policy"]!;
    for (const x of ["default-src 'self'", "connect-src 'self'", "frame-ancestors 'none'", "object-src 'none'"]) expect(csp).toContain(x);
    expect(csp).not.toMatch(/https?:|\*/);
  });
  it("依瀏覽器語言選首頁", () => {
    expect(["zh-TW,zh;q=0.9", "zh-HK", "en-US", "fr", "", null].map(pickLocale)).toEqual(["zh-tw", "zh-tw", "en", "en", "en", "en"]);
  });
});
