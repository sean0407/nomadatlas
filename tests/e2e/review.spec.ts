/** 交叉審查找到的問題：每一條都是修正前會失敗的情境。 */
import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { runAdmin } from "../../src/server/admin";
import { createInvite } from "../../src/server/introducers";
import { HERE, near, openPick, own, pickIds, S, spotId, url, visitor, DB_URL } from "./data";

// 同一個 worker 可能分好幾次跑這個檔案，所以每次重新連線
let sql: postgres.Sql;
test.beforeAll(() => {
  sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
});
test.afterAll(() => sql.end());

test("全新瀏覽器在兩個分頁同時建立連結，兩個都刪得掉", async ({ browser }, info) => {
  const ctx = await visitor(browser, info);
  const pages = [await ctx.newPage(), await ctx.newPage()];
  await pages[0]!.goto(url(own(info, 30)));
  await pages[0]!.getByTestId("save").click();
  for (const p of pages) await p.goto("/en/mine");
  await Promise.all(pages.map((p) => p.getByTestId("create-link").click()));
  await expect(pages[0]!.getByTestId("share-url")).toHaveCount(2);
  for (let left = 1; left >= 0; left--) {
    await pages[0]!.getByTestId("delete-link").first().click();
    await expect(pages[0]!.getByTestId("share-url")).toHaveCount(left);
  }
  await ctx.close();
});

test("管理者用命令列隱藏地點，下一次打開就看不到", async ({ browser }, info) => {
  const n = own(info, 31);
  const ctx = await visitor(browser, info);
  const page = await ctx.newPage();
  const hidden = async () => (await (await ctx.request.get("/api/spots?fresh=1")).json()).x.includes(spotId(n));
  await page.goto(url(n));
  await expect(page.getByTestId("spot-name")).toBeVisible();
  expect(await hidden()).toBe(false);
  await runAdmin(sql, ["hide", "spot", spotId(n)], { site: "", now: new Date() });
  await page.reload();
  await expect(page.getByTestId("place-missing")).toBeVisible();
  expect(await hidden()).toBe(true);
  await runAdmin(sql, ["unhide", "spot", spotId(n)], { site: "", now: new Date() });
  expect(await hidden()).toBe(false);
  await page.reload();
  await expect(page.getByTestId("spot-name")).toBeVisible();
  await ctx.close();
});

test("地點清單還沒載入就定位：不在台北仍然說得出來", async ({ browser }, info) => {
  const ctx = await visitor(browser, info, { at: { lat: 22.63, lon: 120.3 } });
  const page = await ctx.newPage();
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  await page.route("**/data/base.json", async (r) => { await gate; await r.continue(); });
  await page.goto("/en");
  await page.getByTestId("locate").click();
  await expect(page.getByTestId("locate")).toBeDisabled();
  release();
  await expect(page.getByTestId("locate-problem")).toContainText("Taipei");
  await expect(page.getByTestId("results")).toHaveCount(0);
  await ctx.close();
});

test("定位途中改選行政區：晚到的定位不會把畫面切走", async ({ page }) => {
  await page.goto("/en");
  await expect(page.getByTestId("station")).toBeEnabled();
  await page.evaluate((here) => {
    navigator.geolocation.getCurrentPosition = (ok) => {
      (window as unknown as { answer: () => void }).answer = () => ok({ coords: { latitude: here.lat, longitude: here.lon, accuracy: 10 } } as GeolocationPosition);
    };
  }, HERE);
  await page.getByTestId("locate").click();
  await near(page, "daan");
  await expect(page.getByTestId("pick")).toHaveCount(3);
  await page.evaluate(() => (window as unknown as { answer: () => void }).answer());
  await page.waitForTimeout(300);
  expect(page.url()).toContain("near=daan");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("In Da’an District");
});

test("重新整理定位結果後，再按一次定位就回到結果", async ({ browser }, info) => {
  const ctx = await visitor(browser, info, { at: HERE });
  const page = await ctx.newPage();
  await page.goto("/en?near=me");
  await expect(page.getByTestId("station")).toBeEnabled();
  await page.getByTestId("locate").click();
  await expect(page.getByTestId("pick")).toHaveCount(3);
  await ctx.close();
});

test("已確認「沒有」時，摘要不說「還沒有人確認」", async ({ browser }, info) => {
  const ctx = await visitor(browser, info);
  const page = await ctx.newPage();
  await page.route("**/api/spots", async (r) => {
    const res = await r.fetch();
    const data = await res.json();
    const no = { status: "confirmed", answer: false, yes: 0, no: 1, onSite: true, last: new Date().toISOString(), old: false };
    data.f = Object.fromEntries([...Array(6).keys(), S.roomSeat - 1].map((i) => [spotId(i + 1), { outlets: no }]));
    await r.fulfill({ response: res, json: data });
  });
  await page.goto("/zh-tw?near=daan&needs=outlets");
  await expect(page.getByTestId("fact-outlets").first()).toContainText("沒有插座");
  await expect(page.getByTestId("none-confirmed")).toHaveText("還沒有人在現場確認這幾個地方符合你要的條件。 當第一個回報的人");
  await ctx.close();
});

test("推薦卡片標明營業時間是介紹者提供的", async ({ browser }, info) => {
  const ctx = await visitor(browser, info);
  const page = await ctx.newPage();
  await page.route("**/api/spots", async (r) => {
    const res = await r.fetch();
    const data = await res.json();
    const day = { open: "00:00", close: "23:59" };
    data.h = { [spotId(S.confirmed)]: [{ weekday: day, weekend: day }, false, new Date().toISOString()] };
    await r.fulfill({ response: res, json: data });
  });
  // 固定在台北中午：晚上十點後跑，待兩小時會超過打烊時間，順序就不一樣
  await page.clock.setFixedTime(new Date(`${new Date().toISOString().slice(0, 10)}T04:00:00Z`));
  await page.goto("/en?near=daan&needs=outlets");
  await expect.poll(async () => (await pickIds(page))[0]).toBe(S.confirmed);
  await expect(page.getByTestId("hours-from")).toHaveText("From an introducer");
  // 只有不知道的那幾個才說還沒有人確認
  await expect(page.getByTestId("hours-unknown")).toHaveCount(0);
  await expect((await openPick(page, 1)).getByTestId("hours-unknown")).toBeVisible();
  await ctx.close();
});

test("瀏覽器不能存資料：兩個地點都還在，並說明關掉分頁會不見", async ({ browser }, info) => {
  const ctx = await visitor(browser, info);
  await ctx.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException("blocked", "QuotaExceededError"); };
  });
  const page = await ctx.newPage();
  await page.goto(`/en?near=daan`);
  for (const i of [0, 1]) {
    await (await openPick(page, i)).getByTestId("see").click();
    await expect(page.getByTestId("spot-name").filter({ visible: true })).toBeVisible();
    // 前一頁會留在背景（隱藏），只按看得到的那一個
    await page.getByTestId("save").filter({ visible: true }).click();
    await page.goBack();
    await expect(page.getByTestId("pick").first()).toBeVisible();
  }
  await page.getByRole("link", { name: "My places" }).click();
  await expect(page.getByTestId("my-places").getByRole("listitem")).toHaveCount(2);
  await expect(page.getByTestId("not-stored")).toBeVisible();
  await ctx.close();
});

test("介紹送出途中欄位不能再改", async ({ browser }, info) => {
  const { code } = await createInvite(sql, 1, new Date());
  const ctx = await visitor(browser, info);
  expect((await ctx.request.post("/api/join", { data: { code, nickname: `虛構慢送 ${info.project.name} ${info.retry}` } })).status()).toBe(201);
  const page = await ctx.newPage();
  let release = () => {};
  const gate = new Promise<void>((r) => { release = r; });
  await page.route("**/introduction", async (r) => { await gate; await r.abort(); });
  await page.goto(url(own(info, 33)));
  await page.getByTestId("introduce-open").click();
  await page.getByTestId("introduce-wifi-yes").check();
  await page.getByTestId("introduce-submit").click();
  await expect(page.getByLabel("One tip")).toBeDisabled();
  await expect(page.getByTestId("introduce-wifi-no")).toBeDisabled();
  release();
  // 沒送出去：說明原因、焦點在說明上、填過的內容還在，再按一次就能送出
  await expect(page.getByTestId("introduce-status")).toContainText("wasn’t");
  await expect(page.getByTestId("introduce-status")).toBeFocused();
  await expect(page.getByTestId("introduce-wifi-yes")).toBeChecked();
  await page.unroute("**/introduction");
  await page.getByTestId("introduce-submit").click();
  await expect(page.getByTestId("introduce-status")).toContainText("Published");
  await ctx.close();
});

test("只改別的內容時不送營業時間；勾「沒有變」才重新確認", async ({ browser }, info) => {
  const { code } = await createInvite(sql, 1, new Date());
  const ctx = await visitor(browser, info);
  expect((await ctx.request.post("/api/join", { data: { code, nickname: `虛構營業 ${info.project.name} ${info.retry}` } })).status()).toBe(201);
  const page = await ctx.newPage();
  await page.goto(url(own(info, 35)));
  const publish = async () => {
    const sent = page.waitForRequest("**/introduction");
    await page.getByTestId("introduce-wifi-yes").check();
    await page.getByTestId("introduce-submit").click();
    const body = (await sent).postDataJSON() as { hours?: unknown };
    await expect(page.getByTestId("introduce-status")).toContainText("Published");
    return body;
  };
  await page.getByTestId("introduce-open").click();
  await page.getByTestId("weekday-closed").check();
  await expect(page.getByTestId("hours-same")).toHaveCount(0);
  expect((await publish()).hours).toEqual({ weekday: "closed", weekend: null });
  await page.getByTestId("introduce-open").click();
  expect(await publish()).not.toHaveProperty("hours");
  await page.getByTestId("introduce-open").click();
  await page.getByTestId("hours-same").check();
  expect((await publish()).hours).toEqual({ weekday: "closed", weekend: null });
  await ctx.close();
});

test("第二個邀請連結存不進瀏覽器時，用的是新的邀請碼", async ({ browser }, info) => {
  const ctx = await visitor(browser, info);
  const page = await ctx.newPage();
  const [first, second] = ["a".repeat(43), "b".repeat(43)];
  await page.goto(`/en/join#${first}`);
  await expect(page.getByTestId("join-submit")).toBeEnabled();
  await page.evaluate((hash) => {
    Storage.prototype.setItem = () => { throw new DOMException("full", "QuotaExceededError"); };
    window.location.hash = hash;
  }, second);
  await expect.poll(() => page.url()).not.toContain("#");
  await page.getByLabel("Nickname").fill("虛構測試");
  const sent = page.waitForRequest("**/api/join");
  await page.getByTestId("join-submit").click();
  expect((await sent).postDataJSON().code).toBe(second);
  await ctx.close();
});

test("換一批後焦點移到標題，之後不會自己跳回頂端", async ({ page }) => {
  await page.goto("/en?near=daan");
  await expect(page.getByTestId("pick")).toHaveCount(3);
  await page.getByTestId("more").click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("重新整理後位置不見了，說得出原因", async ({ page }) => {
  await page.goto("/en?near=me");
  await expect(page.getByTestId("location-gone")).toBeVisible();
  await expect(page.getByTestId("results")).toHaveCount(0);
});

test("用鍵盤瀏覽車站不會馬上跳走，按按鈕才前往", async ({ page, isMobile }) => {
  test.skip(isMobile, "手機沒有實體鍵盤");
  await page.goto("/en");
  const station = page.getByTestId("station");
  await expect(station).toBeEnabled();
  await station.focus();
  await page.keyboard.press("z"); // 用字母跳到車站，不會送出
  await station.selectOption({ index: 2 });
  await expect(page.getByTestId("results")).toHaveCount(0);
  await page.getByTestId("go").click();
  await expect(page.getByTestId("results")).toBeVisible();
});

test("快速回報連送兩次，仍然可以刪除自己的回答", async ({ browser }, info) => {
  const ctx = await visitor(browser, info, { at: HERE });
  const page = await ctx.newPage();
  await page.goto("/en/report");
  await page.locator("#search").fill("虛構");
  await page.getByTestId("search-results").getByRole("button").first().click();
  for (const answer of ["wifi-yes", "wifi-no"]) {
    await page.getByTestId(answer).check();
    await page.getByTestId("answers-submit").click();
    await expect(page.getByTestId("answers-status")).toContainText("Thanks");
    await expect(page.getByTestId("answers-remove")).toBeVisible();
  }
  await page.getByTestId("answers-remove").click();
  await expect(page.getByTestId("answers-remove")).toHaveCount(0);
  await ctx.close();
});
