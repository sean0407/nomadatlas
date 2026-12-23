import { expect, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { away, HERE, spotId } from "../fixtures/spots";

/** 測試資料庫裡虛構地點的編號 */
export const S = { confirmed: 1, mentioned: 2, stale: 3, conflict: 4, none: 5, callable: 6, pool: 100, long: 300, room: 400, roomSeat: 401, roomLong: 403 };
export const LONG_NAME = "虛構超級長店名手沖咖啡與自家烘焙甜點工作室兼共享閱讀空間 TheExtremelyLongFictionalRoastery&CoworkingCafé Taipei";
export { HERE, spotId };
export const DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/nomadatlas_test";

export const url = (n: number, lang = "en") => `/${lang}/place?id=${spotId(n)}`;
/** 手機與電腦兩個專案平行跑，各用各的地點 */
export const own = (info: TestInfo, k: number) => S.pool + k + (info.project.name === "mobile" ? 0 : 40);

/**
 * 備用地點的排法（公尺）。放在離 HERE 超過第一層搜尋範圍（2.5 公里）的地方、另一個行政區，
 * 平行執行的測試在上面回報時，才不會改變 HERE 附近的推薦順序。
 */
export const poolOffset = (i: number) => ({ north: 3000 + (i % 10) * 120, east: (i - 40) * 25 });
/** 備用地點的座標，用來模擬人在現場 */
export const place = (n: number) => {
  const { north, east } = poolOffset(n - S.pool);
  return away(north, east);
};

let visitors = 0;
/** 全新的使用者（沒有 cookie）；每個人算不同的來源，頻率限制才不會互相影響 */
export async function visitor(browser: Browser, info: TestInfo, opts: { at?: { lat: number; lon: number; accuracy?: number } | null } = {}): Promise<BrowserContext> {
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, locale } = info.project.use;
  return browser.newContext({
    baseURL: info.project.use.baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, locale: locale ?? "en-US",
    extraHTTPHeaders: { "x-test-visitor": `${process.pid}-${++visitors}` },
    ...(opts.at ? { geolocation: { latitude: opts.at.lat, longitude: opts.at.lon, accuracy: opts.at.accuracy ?? 15 }, permissions: ["geolocation"] } : {}),
  });
}

export const pickIds = (page: Page) => page.getByTestId("pick").evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-spot")!.slice(-12))));

/** 首頁：選一個捷運站或行政區，再按按鈕前往 */
export async function near(page: Page, id: string | { label: string }) {
  await page.getByTestId("station").selectOption(id);
  await page.getByTestId("go").click();
}

/** 展開第 i 個選擇（一次只展開一個，第一個本來就是展開的） */
export async function openPick(page: Page, i: number) {
  const pick = page.getByTestId("pick").nth(i);
  if ((await pick.getAttribute("data-open")) !== "true") await pick.getByRole("heading", { level: 2 }).getByRole("button").click();
  await expect(pick).toHaveAttribute("data-open", "true");
  return pick;
}

export async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "水平捲動").toBeLessThanOrEqual(0);
}

/** 把瀏覽器的時間固定在今天台北某個時刻，測試不會因為執行的時間不同而有不同結果 */
export const freeze = (page: Page, time: string) => page.clock.setFixedTime(new Date(`${new Date(Date.now() + 480 * 60_000).toISOString().slice(0, 10)}T${time}:00+08:00`));

/** 台北時間，從現在起 minutes 分鐘後 */
export const taipeiTime = (minutes: number) => new Date(Date.now() + (minutes + 480) * 60_000).toISOString().slice(11, 16);
