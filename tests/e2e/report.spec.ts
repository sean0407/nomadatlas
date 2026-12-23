import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { DB_URL, HERE, near, noOverflow, own, place, S, spotId, url, visitor } from "./data";

test("在現場：一個畫面回答完，一次送出，馬上變成已確認；可以刪除自己的回答", async ({ browser }, info) => {
  const n = own(info, 0);
  const ctx = await visitor(browser, info, { at: place(n) });
  const page = await ctx.newPage();
  await page.goto(url(n));
  // 還沒點任何一題就沒有送出鈕；再點一次同一個答案就取消
  await expect(page.getByTestId("answers-submit")).toHaveCount(0);
  await page.getByTestId("outlets-yes").check();
  await page.getByTestId("outlets-yes").uncheck();
  await expect(page.getByTestId("answers-submit")).toHaveCount(0);
  await page.getByTestId("outlets-no").check();
  await page.getByTestId("outlets-yes").check();
  await expect(page.getByTestId("outlets-no")).not.toBeChecked();
  await page.getByTestId("quiet-no").check();
  await page.getByTestId("answers-submit").click();
  await expect(page.getByTestId("answers-status")).toHaveText("Thanks. Saved as confirmed on site.");
  await expect(page.getByTestId("answers-status")).toBeFocused();
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-status", "confirmed");
  await expect(page.getByTestId("fact-outlets")).toContainText("1 person confirmed on site");
  await expect(page.getByTestId("fact-quiet")).toHaveAttribute("data-answer", "false");
  await expect(page.getByTestId("fact-wifi")).toHaveAttribute("data-status", "none");
  await noOverflow(page);
  // 回到推薦清單，這個地方已經排到前面
  await page.getByRole("link", { name: "Find a place" }).first().click();
  await near(page, "zhongshan");
  await page.getByTestId("need-outlets").check();
  await expect(page.locator(`[data-spot="${spotId(n)}"]`)).toBeVisible();
  await page.goto(url(n));
  await page.getByTestId("answers-remove").click();
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-status", "none");
  await expect(page.getByTestId("answers-remove")).toHaveCount(0);
  await ctx.close();
});

test("不在現場：只算有人提到；同一裝置重答會取代，不會多算", async ({ browser }, info) => {
  const n = own(info, 1);
  const ctx = await visitor(browser, info, { at: { lat: 25.09, lon: 121.52 } });
  const page = await ctx.newPage();
  await page.goto(url(n, "zh-tw"));
  await page.getByTestId("outlets-yes").check();
  await page.getByTestId("answers-submit").click();
  await expect(page.getByTestId("answers-status")).toContainText("有人提到");
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-status", "mentioned");
  await page.getByTestId("outlets-no").check();
  await page.getByTestId("answers-submit").click();
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-answer", "false");
  await expect(page.getByTestId("fact-outlets")).toContainText("1 人提到");
  await ctx.close();
});

test("兩個人說法不同：顯示說法不一與各自人數", async ({ browser }, info) => {
  const n = own(info, 2);
  for (const answer of ["outlets-yes", "outlets-no"]) {
    const ctx = await visitor(browser, info, { at: place(n) });
    const page = await ctx.newPage();
    await page.goto(url(n));
    await page.getByTestId(answer).check();
    await page.getByTestId("answers-submit").click();
    await expect(page.getByTestId("answers-status")).toContainText("Saved as confirmed");
    await ctx.close();
  }
  const ctx = await visitor(browser, info);
  const page = await ctx.newPage();
  await page.goto(url(n));
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-status", "conflict");
  await expect(page.getByTestId("fact-outlets")).toContainText("1 said yes, 1 said no");
  await ctx.close();
});

test("沒有存到時說清楚，填好的回答還在，可以再試", async ({ browser }, info) => {
  const ctx = await visitor(browser, info, { at: HERE });
  const page = await ctx.newPage();
  await page.route("**/reports", (r) => r.abort());
  await page.goto(url(own(info, 3)));
  await page.getByTestId("outlets-yes").check();
  await page.getByTestId("answers-submit").click();
  await expect(page.getByTestId("answers-status")).toContainText(/saved/);
  await expect(page.getByTestId("answers-status")).toBeFocused();
  await expect(page.getByTestId("outlets-yes")).toBeChecked();
  await page.unroute("**/reports");
  await page.getByTestId("answers-submit").click();
  await expect(page.getByTestId("fact-outlets")).toHaveAttribute("data-status", "mentioned");
  await ctx.close();
});

test("現場與否由伺服器判斷；壞輸入與太頻繁會被擋；資料庫沒有座標", async ({ browser }, info) => {
  const n = own(info, 4);
  const ctx = await visitor(browser, info);
  const send = (data: unknown, id = n) => ctx.request.post(`/api/spots/${spotId(id)}/reports`, { data });
  const far = await send({ answers: { wifi: true }, onSite: true, position: { lat: 25.2, lon: 121.4, accuracy: 5 } });
  expect(await far.json()).toEqual({ onSite: false });
  expect(await (await send({ answers: { quiet: true }, position: { ...place(n), accuracy: 5 } })).json()).toEqual({ onSite: true });
  expect((await send({ answers: { x: true } })).status()).toBe(400);
  expect((await send({ answers: { wifi: true } }, 99_999)).status()).toBe(404);
  let status = 200;
  for (let i = 0; i < 40 && status !== 429; i++) status = (await send({ answers: { wifi: true } })).status();
  expect(status).toBe(429);
  const sql = postgres(DB_URL, { max: 1 });
  const dump = JSON.stringify(await sql`select * from public.spot_reports where spot_id = ${spotId(n)}`);
  await sql.end();
  expect(dump).not.toMatch(/25\.2|121\.4|121\.5/);
  await ctx.close();
});

test("快速回報：找出我在哪一家，回答完接著下一家；位置只問一次", async ({ browser }, info) => {
  const n = own(info, 5);
  const ctx = await visitor(browser, info, { at: place(n) });
  const page = await ctx.newPage();
  await page.goto("/zh-tw/report");
  await page.getByTestId("report-locate").click();
  await page.getByTestId("near").getByRole("button").first().click();
  await expect(page.getByTestId("report-place")).toHaveText(`虛構備用咖啡 ${n - S.pool + 1}`);
  await expect(page.getByTestId("report-place")).toBeFocused();
  // 剛剛拿到的位置還能用，就算現在拿不到位置也算在現場
  await page.evaluate(() => { navigator.geolocation.getCurrentPosition = () => { throw new Error("不應該再問一次"); }; });
  for (const q of ["outlets", "wifi", "quiet", "calls", "long_stay"]) await page.getByTestId(`${q}-yes`).check();
  await page.getByTestId("answers-submit").click();
  await expect(page.getByTestId("answers-status")).toContainText("現場");
  await noOverflow(page);
  await page.getByTestId("report-next").click();
  await page.getByTestId("search").fill(`備用咖啡 ${n - S.pool + 1}`);
  await expect(page.getByTestId("search-results").getByRole("button", { name: `虛構備用咖啡 ${n - S.pool + 1}`, exact: true })).toBeVisible();
  await page.goto(url(n, "zh-tw"));
  for (const q of ["outlets", "wifi", "quiet", "calls", "long_stay"]) await expect(page.getByTestId(`fact-${q}`)).toHaveAttribute("data-status", "confirmed");
  await ctx.close();
});

test("回報歇業：一個人在現場回報就會顯示；兩個人回報就排到後面", async ({ browser }, info) => {
  const n = own(info, 6);
  for (let i = 1; i <= 2; i++) {
    const ctx = await visitor(browser, info, { at: place(n) });
    const page = await ctx.newPage();
    await page.goto(url(n));
    await page.getByTestId("issues").locator("summary").click();
    await page.getByTestId("issue-closed").click();
    await expect(page.getByTestId("issue-status")).not.toBeEmpty();
    await expect(page.getByTestId("issue-note")).toContainText(String(i));
    await ctx.close();
  }
  const ctx = await visitor(browser, info);
  const live = await (await ctx.request.get("/api/spots?fresh=1")).json();
  expect(live.q[spotId(n)]).toMatchObject([{ kind: "closed", n: 2 }]);
  await ctx.close();
});

test("意見回饋：空的不能送，送出後清空；資料庫裡只有文字", async ({ browser }, info) => {
  const ctx = await visitor(browser, info);
  const page = await ctx.newPage();
  await page.goto("/zh-tw/about");
  await page.getByTestId("feedback-submit").click();
  await expect(page.getByTestId("feedback-status")).not.toBeEmpty();
  const text = `虛構意見 ${info.project.name} ${info.retry} <b>測試</b>`;
  await page.locator("#message").fill(text);
  await page.getByTestId("feedback-submit").click();
  await expect(page.locator("#message")).toHaveValue("");
  const sql = postgres(DB_URL, { max: 1 });
  const rows = await sql`select * from public.feedback where message = ${text}`;
  await sql.end();
  expect(rows).toHaveLength(1);
  expect(Object.keys(rows[0]!).sort()).toEqual(["created_at", "id", "kind", "message"]);
  await ctx.close();
});
