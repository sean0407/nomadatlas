/** 網站本身：轉址、安全標頭、標題、搜尋引擎設定、找不到的頁面。不需要兩種螢幕各跑一次。 */
import { expect, test } from "@playwright/test";
import { SECURITY_HEADERS } from "../../src/server/headers";
import { near, S, spotId, url } from "./data";

test.skip(({ isMobile }) => isMobile, "和螢幕大小無關");
const PAGES = ["", "/report", "/mine", "/me", "/join", "/list", "/how", "/meeting-rooms", "/about", "/sources", "/privacy", "/terms"];

test("首頁依瀏覽器語言轉址，保留查詢字串", async ({ request }) => {
  for (const [lang, to] of [["zh-TW,zh;q=0.9", "/zh-tw?near=daan"], ["en-US", "/en?near=daan"], ["ja", "/en?near=daan"]]) {
    const r = await request.get("/?near=daan", { headers: { "accept-language": lang! }, maxRedirects: 0 });
    expect(r.status()).toBe(302);
    expect(r.headers().location).toBe(to);
  }
});

test("每一頁都有安全標頭、唯一的標題與正確的語言", async ({ request }) => {
  const titles = new Map<string, string>();
  for (const lang of ["en", "zh-tw"]) {
    for (const p of PAGES) {
      const r = await request.get(`/${lang}${p}`);
      expect(r.status(), `/${lang}${p}`).toBe(200);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) expect(r.headers()[k.toLowerCase()], `/${lang}${p} ${k}`).toBe(v);
      const html = await r.text();
      expect(html).toContain(`<html lang="${lang === "en" ? "en" : "zh-Hant-TW"}"`);
      const title = /<title>([^<]+)<\/title>/.exec(html)![1]!;
      expect(titles.get(title), `${title} 重複`).toBeUndefined();
      titles.set(title, p);
      expect(/<meta name="robots" content="noindex/.test(html), `/${lang}${p} 是否收錄`).toBe(["/mine", "/me", "/join", "/list"].includes(p));
    }
  }
});

test("地點頁的標題是店名；分享預覽也是", async ({ request }) => {
  const html = await (await request.get(url(S.room))).text();
  expect(html).toContain("<title>Fictional Huts Daan | NomadAtlas</title>");
  expect(html).toMatch(/<meta property="og:title" content="Fictional Huts Daan \| NomadAtlas"/);
  expect(await (await request.get(url(S.room, "zh-tw"))).text()).toContain("<title>虛構小屋 大安館 | NomadAtlas</title>");
  const long = await request.get(url(S.long));
  expect(await long.text()).toContain("&amp;Coworking"); // 店名有特殊字元時不會變成標籤
  expect(long.headers()["content-security-policy"]).toBe(SECURITY_HEADERS["Content-Security-Policy"]);
});

test("網站地圖、robots、圖示、分享圖、靜態檔快取", async ({ request }) => {
  const map = await (await request.get("/sitemap.xml")).text();
  expect(map.match(/<loc>/g)).toHaveLength(14);
  expect(map).not.toContain("/mine");
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /api/");
  for (const f of ["/og.png", "/icon-192.png", "/icon-512.png", "/apple-touch-icon.png", "/icon.svg", "/manifest.webmanifest"]) expect((await request.get(f)).status(), f).toBe(200);
  expect((await request.get("/tiles/info.json")).headers()["cache-control"]).toContain("max-age=604800");
});

test("找不到的網址是 404，兩種語言都有回首頁的連結", async ({ page }) => {
  const r = await page.goto("/zh-tw/nothing-here");
  expect(r!.status()).toBe(404);
  await expect(page.locator('main a[href="/en"]')).toBeVisible();
  await expect(page.locator('main a[href="/zh-tw"]')).toBeVisible();
});

test("API：未知路徑、方法、跨站寫入都被擋下；不快取", async ({ request }) => {
  expect((await request.get("/api/nothing")).status()).toBe(404);
  expect((await request.put("/api/me")).status()).toBe(405);
  const cross = await request.post(`/api/spots/${spotId(1)}/reports`, { data: { answers: { wifi: true } }, headers: { origin: "https://evil.example" } });
  expect(cross.status()).toBe(403);
  const live = await request.get("/api/spots");
  expect(live.status()).toBe(200);
  expect(live.headers()["cache-control"]).toBe("no-store");
  expect(await (await request.get("/api/health")).json()).toEqual({ ok: true });
});

test("資料來源頁有署名、版本、授權，以及每一家業者的查證日期", async ({ page }) => {
  await page.goto("/en/sources");
  const s = page.getByTestId("spot-sources");
  await expect(s).toContainText("© 2026 Foursquare Labs, Inc. All rights reserved.");
  await expect(s.getByRole("link", { name: "CDLA-Permissive-2.0" }).first()).toBeVisible();
  await expect(s.getByRole("link", { name: /Overture Maps Foundation/ })).toBeVisible();
  await expect(page.locator('a[href="https://www.openstreetmap.org/copyright"]')).toBeVisible();
  await expect(page.getByText("JustCo")).toBeVisible();
});

test("會議室頁：每一個都在網頁原始碼裡，可以用行政區篩選", async ({ page, request }) => {
  const html = await (await request.get("/zh-tw/meeting-rooms")).text();
  expect(html).toContain("虛構小屋 大安館");
  const json = JSON.parse(/<script type="application\/ld\+json">(\{"@context":"https:\/\/schema\.org","@type":"ItemList".*?)<\/script>/.exec(html)![1]!);
  expect(json.numberOfItems).toBe(3);
  expect(json.itemListElement).toHaveLength(3);
  await page.goto("/en/meeting-rooms");
  const shown = page.getByTestId("rooms").getByRole("listitem");
  await expect(shown).toHaveCount(3);
  await page.getByTestId("rooms-daan").check();
  await expect(shown).toHaveCount(2);
  await expect(page.getByTestId("rooms").getByRole("link", { name: "Fictional Huts Daan" })).toHaveAttribute("href", url(S.room));
});

test("打開結果連結時畫面不會先閃過首頁再跳動；首頁不用捲動就按得到定位", async ({ browser, baseURL }) => {
  for (const [width, height] of [[320, 640], [375, 812], [1280, 800]] as const) {
    const ctx = await browser.newContext({ baseURL, viewport: { width, height } });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      const w = window as unknown as { cls: number };
      w.cls = 0;
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!(e as unknown as { hadRecentInput: boolean }).hadRecentInput) w.cls += (e as unknown as { value: number }).value; })).observe({ type: "layout-shift", buffered: true });
    });
    await page.route("**/data/base.json", async (r) => { await new Promise((ok) => setTimeout(ok, 600)); await r.continue(); });
    for (const q of ["?near=daan", "?mode=mix&near=daan"]) {
      await page.goto(`/zh-tw${q}`, { waitUntil: "commit" });
      await expect(page.getByTestId("results-loading").filter({ visible: true })).toBeVisible();
      await expect(page.getByTestId("finder").filter({ visible: true })).toHaveCount(0);
      await expect(page.getByTestId("pick").first()).toBeVisible();
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (window as unknown as { cls: number }).cls), `${width} ${q} 畫面跳動`).toBeLessThan(0.1);
    }
    await page.goto("/zh-tw");
    const locate = (await page.getByTestId("locate").filter({ visible: true }).boundingBox())!;
    const tabs = width < 720 ? 58 : 0;
    expect(locate.y + locate.height, `${width} 定位按鈕在第一個畫面裡`).toBeLessThanOrEqual(height - tabs);
    await ctx.close();
  }
});

test("使用次數只送出動作名稱", async ({ page }) => {
  // 測試工具看不到 sendBeacon 的內容，所以在頁面裡記下來
  await page.addInitScript(() => {
    const w = window as unknown as { sent: Promise<string>[] };
    w.sent = [];
    navigator.sendBeacon = (url, body) => (w.sent.push(new Response(body as BodyInit).text().then((x) => `${String(url)} ${x}`)), true);
  });
  await page.goto("/en");
  await expect(page.getByTestId("station")).toBeEnabled();
  await near(page, "daan");
  await expect.poll(() => page.evaluate(() => Promise.all((window as unknown as { sent: Promise<string>[] }).sent))).toEqual(['/api/count {"name":"find_work"}']);
});
