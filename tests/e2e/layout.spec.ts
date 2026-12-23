/**
 * 版面與無障礙：每個畫面用超長的虛構資料，在 320、375 與電腦寬度各檢查一次，並存截圖給人看。
 * 截圖位置：screenshots/（GitHub Actions 會附在那次執行裡）。畫面上的地點、暱稱、留言都是測試資料。
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import postgres from "postgres";
import { createInvite } from "../../src/server/introducers";
import { DB_URL, LONG_NAME, noOverflow, openPick, S, spotId, taipeiTime, url } from "./data";

const SHOTS = "screenshots";
const sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
test.afterAll(() => sql.end());

const SIZES = [
  { w: 320, h: 640, lang: "zh-tw" }, { w: 320, h: 640, lang: "en" },
  { w: 375, h: 760, lang: "en" }, { w: 375, h: 760, lang: "zh-tw" },
  { w: 1280, h: 800, lang: "zh-tw" }, { w: 1280, h: 800, lang: "en" },
] as const;

async function check(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await noOverflow(page);
  // 有文字的區塊不可以被擠成一行一兩個字；可以按的東西至少 24×24，主要的選項至少 44 高
  const bad = await page.evaluate(() => {
    const out: string[] = [];
    const main = document.querySelector("main")!;
    for (const el of main.querySelectorAll<HTMLElement>("p, li, dd, dt, h1, h2, h3, label, span, strong, a, button, legend")) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join("");
      const r = el.getBoundingClientRect();
      if (!text || !r.width || r.height <= 1 || getComputedStyle(el).position === "absolute") continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (text.length > 6 && r.width < size * 4 && r.height > size * 4) out.push(`擠扁：${text.slice(0, 20)}（${Math.round(r.width)}×${Math.round(r.height)}）`);
      if (r.right > innerWidth + 0.5 || r.left < -0.5) out.push(`超出畫面：${text.slice(0, 20)}`);
    }
    for (const el of main.querySelectorAll<HTMLElement>("button, select, summary, .button, .near__item, .choice span, .chip > span, .mode > span, .need > span, .yesno label > span")) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.width < 24 || r.height < (el.matches(".button, select, span") ? 44 : 24))) out.push(`太小：${el.textContent!.slice(0, 20)}`);
    }
    return out;
  });
  expect(bad, name).toEqual([]);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), name).toEqual([]);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  const canvas = page.locator(".street-map__box canvas");
  if (await canvas.count()) {
    const width = (sel: string) => page.locator(sel).evaluate((e) => Math.round(e.getBoundingClientRect().width));
    expect(Math.abs((await width(".street-map__box canvas")) - (await width(".street-map__box"))), `${name} 拍照後地圖仍鋪滿`).toBeLessThanOrEqual(2);
  }
}

/** 地圖畫好了才拍 */
const map = async (page: Page) => {
  await expect(page.getByTestId("street-map")).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
  // 地圖要鋪滿整個框，標記都要在框裡
  await expect.poll(() => page.evaluate(() => {
    const box = document.querySelector(".street-map__box")!;
    const b = box.getBoundingClientRect();
    const c = box.querySelector("canvas")!.getBoundingClientRect();
    const out = [...box.querySelectorAll(".maplibregl-marker")].map((e) => e.getBoundingClientRect()).filter((r) => r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1);
    return { gap: Math.round(b.width - c.width) > 2, outside: out.length };
  }), "地圖鋪滿、標記在框裡").toEqual({ gap: false, outside: 0 });
};

test.describe("版面、無障礙與截圖", () => {
  test.skip(({ isMobile }) => isMobile, "這裡自己設定三種寬度，只需要跑一次");
  for (const s of SIZES) {
    test(`${s.w} ${s.lang}`, async ({ browser }, info) => {
      test.setTimeout(300_000);
      const ctx: BrowserContext = await browser.newContext({
        baseURL: info.project.use.baseURL, viewport: { width: s.w, height: s.h }, hasTouch: s.w < 1000,
        extraHTTPHeaders: { "x-test-visitor": `layout-${s.w}-${s.lang}` },
      });
      const page = await ctx.newPage();
      const L = `/${s.lang}`;
      const id = (n: string) => `${n}-${s.w}-${s.lang}`;
      const errors: string[] = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(`${m.text()} ${m.location().url}`); });
      page.on("pageerror", (e) => errors.push(e.message));

      await page.goto(L);
      await expect(page.getByTestId("station")).toBeEnabled();
      await check(page, id("find"));
      await page.getByTestId("station").selectOption("mrt-zhongxiao-fuxing");
      await check(page, id("find-picked"));
      await page.goto(`${L}?near=zhongzheng&needs=outlets,wifi,quiet,calls,long_stay&stay=240`);
      await expect(page.getByTestId("pick")).toHaveCount(3);
      await map(page);
      await check(page, id("results"));
      await openPick(page, 1);
      await check(page, id("results-open"));
      await page.goto(`${L}?near=daan&needs=outlets`);
      await expect(page.getByTestId("pick")).toHaveCount(3);
      await map(page);
      await check(page, id("results-states"));
      await page.goto(`${L}?mode=mix&at=${taipeiTime(240)}`);
      await expect(page.getByTestId("station")).toBeEnabled();
      await check(page, id("find-mix"));
      await page.goto(`${L}?mode=mix&at=${taipeiTime(240)}&near=mrt-zhongxiao-fuxing`);
      await expect(page.getByTestId("pick").first()).toBeVisible();
      await map(page);
      await check(page, id("mix"));
      await page.goto(`${L}?mode=mix&near=zhongzheng&at=${taipeiTime(240)}`);
      await expect(page.getByTestId("pick").first()).toBeVisible();
      await map(page);
      await check(page, id("mix-long"));
      await page.goto(url(S.roomLong, s.lang));
      await expect(page.getByTestId("issues")).toBeVisible();
      await map(page);
      await check(page, id("room"));
      await page.goto(`${L}/report`);
      await page.locator("#search").fill("虛構超級");
      await expect(page.getByTestId("search-results")).toBeVisible();
      await check(page, id("report"));
      await page.getByTestId("search-results").getByRole("button").first().click();
      await check(page, id("report-answers"));
      for (const p of ["meeting-rooms", "about", "privacy", "terms", "sources"]) {
        await page.goto(`${L}/${p}`);
        await check(page, id(p));
      }
      await page.goto(url(S.long, s.lang));
      await expect(page.getByTestId("introduction")).toHaveCount(6);
      await page.getByTestId("quiet-yes").check();
      await check(page, id("place"));
      await page.goto(url(S.none, s.lang));
      await expect(page.getByTestId("introductions")).toBeVisible();
      await check(page, id("place-empty"));

      // 我的工作地點：很多很長的名稱
      await page.evaluate(({ ids, name }) => localStorage.setItem("nomadatlas:places", JSON.stringify(ids.map((id, i) => ({ id, name: `${name} ${i + 1}` })))),
        { ids: [...Array.from({ length: 12 }, (_, i) => spotId(S.long + i)), spotId(99_998)], name: LONG_NAME });
      await page.goto(`${L}/mine`);
      await page.locator("#list-title").fill("給下週來台北出差的同事們看的超長清單名稱測試一二三四五六七八九十");
      await page.getByTestId("create-link").click();
      const link = await page.getByTestId("share-url").inputValue();
      await check(page, id("mine"));
      await page.goto(link);
      await expect(page.getByTestId("list-places").getByRole("listitem")).toHaveCount(12);
      await check(page, id("list"));

      const { code } = await createInvite(sql, 1, new Date());
      await page.goto(`${L}/join#${code}`);
      await check(page, id("join"));
      await page.locator("#nickname").fill(`虛構版面測試者最長的暱稱${s.w}${s.lang === "en" ? "英" : "中"}字`);
      await page.getByTestId("join-submit").click();
      await expect(page.getByTestId("me-title")).toBeVisible();
      await page.goto(url(S.long + 5, s.lang));
      await page.getByTestId("introduce-open").click();
      await page.getByTestId("weekday-open").check();
      await page.getByTestId("introduce-wifi-yes").check();
      await page.locator("#tip").fill("字".repeat(60));
      await page.getByTestId("weekday-from").fill("09:00");
      await page.getByTestId("weekday-to").fill("22:00");
      // 寫滿 60 個字時，留言框不可以裁掉最後一行
      expect(await page.locator("#tip").evaluate((el) => el.scrollHeight - el.clientHeight), "留言框裁切").toBeLessThanOrEqual(1);
      await check(page, id("introduce"));
      await page.getByTestId("introduce-submit").click();
      await expect(page.getByTestId("introduce-form")).toHaveCount(0);
      await page.goto(`${L}/me`);
      await page.locator("#search").fill("虛構超級");
      await expect(page.getByTestId("search-results")).toBeVisible();
      await page.getByTestId("delete-ask").click();
      await check(page, id("me"));
      await page.getByTestId("delete-all").click();
      await expect(page.getByTestId("me-deleted")).toBeVisible();
      await page.goto(`${L}/how`);
      await check(page, id("how"));
      expect(errors, "瀏覽器主控台沒有錯誤").toEqual([]);
      await ctx.close();
    });
  }
});

test.describe("鍵盤", () => {
  test.skip(({ isMobile }) => isMobile, "手機沒有實體鍵盤");
  test("只用鍵盤：選行政區 → 看到 3 個推薦 → 選條件 → 展開 → 開地點頁 → 回報", async ({ page }) => {
    const tabTo = async (testId: string) => {
      const target = page.getByTestId(testId).first();
      for (let i = 0; i < 60; i++) {
        if (await target.evaluate((el) => el === document.activeElement || (el.tagName === "LI" && el.contains(document.activeElement)))) return;
        await page.keyboard.press("Tab");
      }
      throw new Error(`按 Tab 到不了 ${testId}`);
    };
    await page.goto("/en");
    await expect(page.getByTestId("station")).toBeEnabled();
    await tabTo("station");
    await page.getByTestId("station").selectOption("daan");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await tabTo("go");
    const outline = await page.getByTestId("go").evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline, "看得到焦點框").not.toBe("none");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await tabTo("need-outlets");
    await page.keyboard.press("Space");
    await expect(page.getByTestId("need-outlets")).toBeChecked();
    await tabTo("pick");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("pick").first()).toHaveAttribute("data-open", "false");
    await page.keyboard.press("Enter");
    await tabTo("see");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("spot-name")).toBeVisible();
    // 不真的寫入，才不會影響別的測試看到的地點
    await page.route("**/reports", (r) => r.abort());
    await tabTo("wifi-yes");
    await page.keyboard.press("Space");
    await tabTo("answers-submit");
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("answers-status")).toBeFocused();
  });
});
