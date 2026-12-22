import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { runAdmin } from "../../src/server/admin";
import { createInvite } from "../../src/server/introducers";
import { noOverflow, own, place, S, spotId, url, visitor, DB_URL } from "./data";

// 同一個 worker 可能分好幾次跑這個檔案，所以每次重新連線
let sql: postgres.Sql;
test.beforeAll(() => {
  sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
});
test.afterAll(() => sql.end());

test("邀請 → 介紹 → 署名 → 別人感謝 → 刪除自己的資料", async ({ browser }, info) => {
  test.setTimeout(90_000);
  const n = own(info, 20);
  const name = `虛構豆子 ${info.project.name} ${info.retry}`;
  const { code } = await createInvite(sql, 14, new Date());
  const me = await visitor(browser, info, { at: place(n) });
  const page = await me.newPage();
  const urls: string[] = [];
  page.on("request", (r) => urls.push(r.url().split("#")[0]!, r.headers().referer ?? ""));
  await page.goto(`/en/join#${code}`);
  // 邀請碼立刻從網址拿掉；切換語言與重新整理後仍然可用
  await expect(page.getByTestId("join-submit")).toBeEnabled();
  expect(page.url()).not.toContain(code);
  await page.getByTestId("lang-zh-tw").click();
  await expect(page.getByLabel("暱稱")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("join-submit")).toBeEnabled();
  await page.getByTestId("lang-en").click();
  await page.getByLabel("Nickname").fill("a@b");
  await page.getByTestId("join-submit").click();
  await expect(page.getByRole("alert").filter({ hasText: "Use 1 to 20 letters" })).toBeVisible();
  await page.getByLabel("Nickname").fill(name);
  await page.getByTestId("join-submit").click();
  await expect(page.getByTestId("me-title")).toHaveText(`Hello, ${name}`);
  expect(urls.filter((u) => u.includes(code)), "邀請碼不可出現在送到伺服器的網址").toEqual([]);

  // 同一個連結給別人用：已失效
  const late = await visitor(browser, info);
  const latePage = await late.newPage();
  await latePage.goto(`/en/join#${code}`);
  await latePage.getByLabel("Nickname").fill("虛構晚到");
  await latePage.getByTestId("join-submit").click();
  await expect(latePage.getByRole("alert").filter({ hasText: "has been used" })).toBeVisible();
  await late.close();

  // 用搜尋找到地點，寫介紹
  await page.getByLabel("Search by name").fill(`備用咖啡 ${n - S.pool + 1}`);
  await page.getByTestId("search-results").getByRole("link", { name: `虛構備用咖啡 ${n - S.pool + 1}`, exact: true }).click();
  await page.getByTestId("introduce-open").click();
  await page.getByTestId("introduce-submit").click();
  await expect(page.getByTestId("introduce-status")).toContainText("Answer at least one question");
  await page.getByTestId("introduce-outlets-yes").check();
  await page.getByTestId("introduce-quiet-no").check();
  await page.getByLabel("One tip").fill("看 https://fake.example");
  await page.getByTestId("introduce-submit").click();
  await expect(page.getByTestId("introduce-status")).toContainText("without web addresses");
  await page.getByLabel("One tip").fill("<b>二樓</b>靠窗的位子有插座");
  await page.getByTestId("weekday-open").check();
  await page.getByTestId("weekday-from").fill("09:00");
  await page.getByTestId("weekday-to").fill("18:30");
  await page.getByTestId("weekend-closed").check();
  await page.getByTestId("introduce-submit").click();
  await expect(page.getByTestId("introduce-status")).toHaveText("Published, and confirmed on site.");
  const mine = page.getByTestId("introduction").filter({ hasText: name });
  await expect(mine).toContainText("<b>二樓</b>靠窗的位子有插座");
  await expect(mine.getByTestId("own")).toBeVisible();
  await expect(mine.getByTestId("thank")).toHaveCount(0);
  await expect(page.getByTestId("hours")).toContainText("09:00–18:30");
  await expect(page.getByTestId("hours-source")).toContainText("Filled in on site by one introducer");
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-status", "confirmed");
  await noOverflow(page);

  // 別人看得到署名並感謝；重新整理後不能再按第二次
  const friend = await visitor(browser, info);
  const other = await friend.newPage();
  await other.goto(url(n));
  await expect(other.getByTestId("introduction")).toContainText(name);
  await other.getByTestId("thank").click();
  await expect(other.getByTestId("thanked")).toBeVisible();
  await expect(other.getByTestId("thanks-count")).toHaveText("1 person went because of this");
  await other.reload();
  await expect(other.getByTestId("thanked")).toBeVisible();
  await expect(other.getByTestId("thank")).toHaveCount(0);

  await page.goto("/en/me");
  await expect(page.getByTestId("me-stats")).toHaveText("You’ve introduced 1 place. People went because of you 1 time.");
  await page.getByTestId("delete-ask").click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByTestId("delete-ask").click();
  await page.getByTestId("delete-all").click();
  await expect(page.getByTestId("me-deleted")).toBeVisible();
  await other.reload();
  await expect(other.getByTestId("introduction")).toHaveCount(0);
  await expect(other.getByTestId("fact-outlets")).toHaveAttribute("data-status", "none");
  await friend.close();
  await me.close();
});

test("沒有身分不能介紹；管理者隱藏後立刻看不到", async ({ browser }, info) => {
  const n = own(info, 21);
  const stranger = await visitor(browser, info);
  const page = await stranger.newPage();
  await page.goto(url(n));
  await expect(page.getByTestId("introductions")).toContainText("Nobody has introduced this place yet");
  await expect(page.getByTestId("introduce-open")).toHaveCount(0);
  expect((await stranger.request.post(`/api/spots/${spotId(n)}/introduction`, { data: { answers: { wifi: true } } })).status()).toBe(403);
  await page.goto("/zh-tw/me");
  await expect(page.getByTestId("me-none")).toContainText("要有邀請連結才能開始");
  await page.goto("/zh-tw/join");
  await expect(page.getByTestId("join-missing")).toBeVisible();

  const { code } = await createInvite(sql, 1, new Date());
  const ctx = await visitor(browser, info);
  const nick = `虛構路人 ${info.project.name} ${info.retry}`;
  expect((await ctx.request.post("/api/join", { data: { code, nickname: nick } })).status()).toBe(201);
  expect((await ctx.request.post("/api/join", { data: { code, nickname: "虛構另一個" } })).status()).toBe(409);
  expect((await ctx.request.post(`/api/spots/${spotId(n)}/introduction`, { data: { answers: { wifi: true }, tip: "不當內容測試" } })).status()).toBe(200);
  for (const bad of [{ answers: {} }, { answers: { x: true } }, { answers: { wifi: 1 } }, { answers: { wifi: true }, hours: { weekday: "x" } }, { answers: { wifi: true }, tip: "字".repeat(61) }]) {
    expect((await ctx.request.post(`/api/spots/${spotId(n)}/introduction`, { data: bad })).status()).toBe(400);
  }
  await page.goto(url(n));
  await expect(page.getByTestId("introduction")).toContainText("不當內容測試");
  await runAdmin(sql, ["hide", "introducer", nick], { site: "", now: new Date() });
  await page.reload();
  await expect(page.getByTestId("introductions")).toContainText("Nobody has introduced this place yet");
  expect((await ctx.request.post(`/api/spots/${spotId(n)}/introduction`, { data: { answers: { wifi: true } } })).status()).toBe(403);
  await ctx.close();
  await stranger.close();
});
