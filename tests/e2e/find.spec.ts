import { expect, test } from "@playwright/test";
import { freeze, HERE, near, noOverflow, openPick, pickIds, S, spotId, taipeiTime, url, visitor } from "./data";

test.describe("坐下來工作", () => {
  test("同意定位：2 次點擊看到 3 個推薦與理由，已確認的排前面；位置不送出", async ({ browser }, info) => {
    const ctx = await visitor(browser, info, { at: HERE });
    const page = await ctx.newPage();
    const sent: string[] = [];
    page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
    await page.goto("/en");
    await page.getByTestId("locate").click(); // 1
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await page.getByTestId("need-outlets").check(); // 2
    await expect.poll(() => pickIds(page)).toEqual([S.confirmed, S.mentioned, S.stale]);
    await expect(page.getByTestId("why").nth(0)).toHaveText("What you need is confirmed");
    await expect(page.getByTestId("why").nth(1)).toContainText("not confirmed on site");
    await expect(page.getByTestId("pick").nth(0)).toContainText(/~\d+ min walk/);
    await expect(page.getByTestId("street-map")).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
    expect(sent.filter((s) => /25\.04|121\.54/.test(s)), "座標不可出現在任何請求").toEqual([]);
    expect(sent.filter((s) => !s.startsWith(info.project.use.baseURL!) && !/^(?:blob|data):/.test(s)), "不連到別的網站").toEqual([]);
    expect(page.url()).toContain("near=me");
    await noOverflow(page);
    await ctx.close();
  });

  test("拒絕定位：說明原因，選行政區就能完成（共 3 次點擊）", async ({ browser }, info) => {
    const ctx = await visitor(browser, info);
    const page = await ctx.newPage();
    await page.goto("/en");
    // 模擬使用者在授權視窗按「封鎖」
    await page.evaluate(() => {
      navigator.geolocation.getCurrentPosition = (_ok, fail) => fail!({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: "" } as GeolocationPositionError);
    });
    await page.getByTestId("locate").click(); // 1
    await expect(page.getByTestId("locate-problem")).toContainText("didn’t share a location");
    await near(page, "daan"); // 2、3
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await expect(page.getByTestId("why").first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("In Da’an District");
    await ctx.close();
  });

  test("捷運站附近、換一批、改條件、上一頁、換語言都可用", async ({ page }) => {
    await page.goto("/en");
    await expect(page.getByTestId("station")).toBeEnabled();
    await near(page, { label: "Zhongxiao Fuxing" });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Near Zhongxiao Fuxing station");
    await expect(page.getByTestId("pick")).toHaveCount(3);
    const first = await pickIds(page);
    expect(first[0]).toBe(S.none); // 沒選條件：最近的在前面
    await page.getByTestId("more").click();
    await expect.poll(() => pickIds(page)).not.toEqual(first);
    await page.goBack();
    await expect.poll(() => pickIds(page)).toEqual(first);
    await page.getByTestId("need-outlets").check();
    await expect.poll(async () => (await pickIds(page))[0]).toBe(S.confirmed);
    await page.reload();
    await expect.poll(async () => (await pickIds(page))[0]).toBe(S.confirmed);
    await page.getByTestId("lang-zh-tw").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("忠孝復興站附近");
    await expect.poll(async () => (await pickIds(page))[0]).toBe(S.confirmed);
    // 按頁首的「找地方」回到一開始
    await page.getByRole("navigation").getByRole("link", { name: "找地方" }).click();
    await expect(page.getByTestId("finder")).toBeVisible();
  });

  test("不在台北時說清楚；沒有人確認時誠實說明", async ({ browser }, info) => {
    const ctx = await visitor(browser, info, { at: { lat: 22.63, lon: 120.3 } });
    const page = await ctx.newPage();
    await page.goto("/zh-tw");
    await expect(page.getByTestId("station")).toBeEnabled();
    await page.getByTestId("locate").click();
    await expect(page.getByTestId("locate-problem")).toContainText("你好像不在台北");
    await near(page, "zhongshan");
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await page.goto("/zh-tw?near=daan&needs=long_stay");
    await expect(page.getByTestId("none-confirmed")).toContainText("還沒有人");
    await expect(page.getByTestId("hours-unknown")).toContainText("營業時間還沒有人確認");
    await ctx.close();
  });

  test("條件用圖示列出：要的排前面，還沒有人確認的寫未確認", async ({ page }) => {
    await page.goto("/zh-tw?near=daan&needs=outlets,wifi,quiet");
    const card = page.getByTestId("pick").first();
    await expect(card.getByTestId("fact-outlets")).toHaveAttribute("data-status", "confirmed");
    await expect(card.getByTestId("fact-quiet")).toHaveText("安靜未確認");
    expect(await card.locator("[data-testid^=fact-]").evaluateAll((e) => e.map((x) => x.getAttribute("data-want")))).toEqual(["true", "true", "true", "false", "false"]);
  });

  test("點首頁的地圖選地方；卡片和街道圖互相連動", async ({ page }) => {
    await page.goto("/zh-tw");
    await expect(page.getByTestId("station")).toBeEnabled();
    const box = (await page.getByTestId("city").boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.62, box.y + box.height * 0.55);
    await expect(page.getByTestId("station")).not.toHaveValue("");
    await expect(page.getByTestId("around")).toContainText("走路 10 分鐘內");
    await page.getByTestId("go").click();
    await expect(page.getByTestId("pick").first()).toBeVisible();
    await page.goto("/zh-tw?near=mrt-zhongxiao-fuxing");
    await expect(page.getByTestId("street-map")).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
    const marks = page.locator("button.map-mark");
    await expect(marks).toHaveCount(3);
    await expect(page.locator("button.map-mark[data-active]")).toHaveText("1");
    // 鍵盤也能按標記（測試地點靠得很近，滑鼠可能按到旁邊的標記）
    await page.getByRole("button", { name: "打開第 3 個選擇" }).press("Enter");
    await expect(page.getByTestId("pick").nth(2)).toHaveAttribute("data-open", "true");
    await expect(page.locator("[data-testid=pick][data-open=true]")).toHaveCount(1);
    await openPick(page, 1);
    await expect(page.locator("button.map-mark[data-active]")).toHaveText("2");
    // 第二批裡最近的，不能也說「離車站最近」；換位置後焦點在標題
    await expect(page.getByTestId("why").getByText("離車站最近", { exact: true })).toHaveCount(1);
    await expect(page.getByTestId("pick").nth(1).getByTestId("go-there")).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=25\.\d+,121\.\d+&travelmode=walking$/);
    await page.getByTestId("more").click();
    await expect(page.getByTestId("pick").first()).toBeVisible();
    await expect(page.getByTestId("why").getByText("離車站最近", { exact: true })).toHaveCount(0);
    await page.getByTestId("change-location").click();
    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  });
});

test.describe("工作中間要開會", () => {
  test("3 次操作看到三種做法：一個地方做完、先工作再走過去、整段租會議室", async ({ browser }, info) => {
    const ctx = await visitor(browser, info, { at: HERE });
    const page = await ctx.newPage();
    const sent: string[] = [];
    page.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));
    await page.goto("/en");
    await page.getByTestId("mode-mix").check(); // 1
    const at = taipeiTime(240);
    await page.getByTestId("at").fill(at); // 2
    await page.getByTestId("locate").click(); // 3
    const picks = page.getByTestId("pick");
    await expect(picks).toHaveCount(3);
    expect(await picks.evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")))).toEqual(["one", "split", "room"]);
    expect((await pickIds(page))[0]).toBe(S.callable);
    await expect(picks.nth(1).getByTestId("cost")).toHaveText("Meeting room is paid");
    const split = await openPick(page, 1);
    await expect(split.getByTestId("then")).toContainText("Fictional Huts Daan");
    const leave = /(\d\d):(\d\d)/.exec((await split.getByTestId("leave").textContent())!)!;
    const gap = (Number(at.slice(0, 2)) * 60 + Number(at.slice(3)) - Number(leave[1]) * 60 - Number(leave[2]) + 1440) % 1440;
    expect(gap, "比會議早 10 分鐘以上，加上走路").toBeGreaterThan(10);
    expect(gap).toBeLessThan(35);
    await expect(split.getByTestId("cost").last()).toHaveText(/book/i);
    await openPick(page, 2);
    await expect(picks.nth(2).getByTestId("book")).toHaveAttribute("href", "https://example.com/book");
    await noOverflow(page);
    // 會議時間只在瀏覽器裡（網址 # 後面）：重新整理後還在，但任何請求都沒有
    await page.goto(page.url().replace("near=me", "near=daan"));
    await page.reload();
    await expect(page.getByTestId("at")).toHaveValue(at);
    await expect(picks).toHaveCount(3);
    expect(sent.filter((s) => s.includes(at) || s.includes(encodeURIComponent(at)))).toEqual([]);
    await ctx.close();
  });

  test("停留時間只在「工作」有效；同一個會議室的標記可以輪流打開每個選擇", async ({ page }) => {
    await page.goto("/zh-tw?mode=mix&near=mrt-zhongxiao-fuxing&stay=240");
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await expect(page.locator('[data-testid^=fact-][data-want="true"]')).toHaveCount(1); // 只有視訊，沒有偷偷加上久坐
    await expect(page.getByTestId("street-map")).toHaveAttribute("data-status", "ready", { timeout: 30_000 });
    const shared = page.getByRole("button", { name: /打開第 \d、\d/ }).first();
    const opened = new Set<string | null>();
    for (let i = 0; i < 2; i++) {
      await shared.press("Enter");
      opened.add(await page.locator("[data-testid=pick][data-open=true]").getAttribute("data-kind"));
    }
    expect(opened.size).toBe(2);
  });

  test("只要開會：最近的會議室、可以視訊的地方、另一家業者", async ({ page }) => {
    await page.goto("/zh-tw?mode=meet&near=daan");
    const picks = page.getByTestId("pick");
    await expect(picks).toHaveCount(3);
    expect(await picks.evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")))).toEqual(["meet", "calls", "meet"]);
    expect(await pickIds(page)).toEqual([S.room, S.callable, S.roomSeat]);
    await expect(picks.first()).toContainText("虛構小屋 大安館");
    await expect(picks.first().getByTestId("paid")).toContainText("2026");
  });

  test("已經過去的時間會提醒，不當成時間條件", async ({ page }) => {
    await freeze(page, "15:00");
    await page.goto("/en?mode=meet&at=13:00");
    await expect(page.getByTestId("at-past")).toContainText(/passed|already/i);
    await page.goto("/en?mode=meet&at=17:00");
    await expect(page.getByTestId("at")).toHaveValue("17:00");
    await expect(page.getByTestId("at-past")).toHaveCount(0);
  });

  test("拉時間軸和打時間是同一個設定", async ({ page }) => {
    await freeze(page, "12:00");
    await page.goto("/en?mode=mix&at=15:00&near=daan");
    const rail = page.getByTestId("at-rail");
    await expect(rail).toHaveAttribute("aria-valuetext", "15:00");
    await rail.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("at")).toHaveValue("15:15");
    await expect.poll(() => page.url()).toContain("#at=15:15");
    await page.getByTestId("at").fill("16:00");
    await expect(rail).toHaveAttribute("aria-valuetext", "16:00");
    // 還沒選時間時，按到第一格也算選了
    await page.goto("/en?mode=mix&near=daan&needs=calls");
    await expect(rail).toHaveAttribute("aria-valuetext", "No time set");
    await rail.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("at")).toHaveValue("12:15");
    // 工作＋開會時看不到「視訊」，但改別的條件不會把它刪掉
    await page.getByTestId("need-wifi").check();
    await page.getByTestId("mode-work").check();
    await expect(page.getByTestId("need-calls")).toBeChecked();
    await page.getByTestId("stay").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("stay")).toHaveAttribute("aria-valuetext", "Half a day");
  });
});

test.describe("讀不到資料", () => {
  test("回報的內容讀不到：照樣推薦，並說明少了什麼", async ({ page }) => {
    await page.route("**/api/spots*", (r) => r.fulfill({ status: 503, json: { error: "server" } }));
    await page.goto("/en?near=daan");
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await expect(page.getByTestId("live-down")).toBeVisible();
    await page.route("**/api/spots/*", (r) => r.fulfill({ status: 503, json: { error: "server" } }));
    await page.goto(url(S.none));
    await expect(page.getByTestId("spot-name")).toHaveText("虛構安靜咖啡");
    await expect(page.getByTestId("live-down")).toBeVisible();
    await expect(page.getByRole("link", { name: "Google Maps" })).toBeVisible();
  });

  test("地點清單載入失敗時可以再試一次", async ({ page }) => {
    let fail = true;
    await page.route("**/data/base.json", (r) => (fail ? r.abort() : r.continue()));
    await page.goto("/en?near=daan");
    await expect(page.getByRole("alert").filter({ hasText: "didn’t load" })).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("pick")).toHaveCount(3);
  });

  test("街道圖載入不了時改用示意圖", async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto("/en?near=mrt-zhongxiao-fuxing");
    await expect(page.getByTestId("pick")).toHaveCount(3);
    await expect(page.getByTestId("spot-chart")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("map-failed")).toBeVisible();
  });
});

test.describe("地點頁", () => {
  const cases = [
    { spot: S.confirmed, status: "confirmed", en: "2 people confirmed on site", zh: "2 人在現場確認" },
    { spot: S.mentioned, status: "mentioned", en: "1 person said so, not on site", zh: "1 人提到，不是在現場回報" },
    { spot: S.stale, status: "stale", en: "more than 90 days ago", zh: "已經超過 90 天" },
    { spot: S.conflict, status: "conflict", en: "2 said yes, 1 said no", zh: "2 人說是，1 人說不是" },
  ];
  for (const c of cases) {
    test(`${c.status} 顯示正確（中英文）`, async ({ page }) => {
      for (const lang of ["en", "zh-tw"] as const) {
        await page.goto(url(c.spot, lang));
        const row = page.getByTestId("fact-outlets");
        await expect(row).toHaveAttribute("data-status", c.status);
        await expect(row).toContainText(lang === "en" ? c.en : c.zh);
      }
    });
  }

  test("沒有人確認的每一項都寫「還沒有人確認」；有地址、外部地圖連結與附近的會議室", async ({ page }) => {
    await page.goto(url(S.none, "zh-tw"));
    for (const q of ["outlets", "wifi", "quiet", "calls", "long_stay"]) await expect(page.getByTestId(`fact-${q}`)).toContainText("還沒有人確認");
    await expect(page.getByTestId("hours-none")).toHaveText("營業時間還沒有人確認。");
    await expect(page.getByTestId("address")).toHaveText("大安區虛構路 5 號");
    await expect(page.getByRole("link", { name: "Google 地圖" })).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/);
    await expect(page.getByTestId("nearby-rooms")).toContainText("虛構小屋 大安館");
  });

  test("會議室：寫出要付費、最短時間、查證日期，不問插座與網路", async ({ page }) => {
    await page.goto(url(S.room));
    await expect(page.getByTestId("spot-name")).toHaveText("Fictional Huts Daan");
    await expect(page.getByTestId("paid")).toContainText("At least 1 hour, then in 30-minute steps");
    await expect(page.getByTestId("paid")).toContainText("2026");
    await expect(page.getByTestId("issues")).toBeVisible();
    await expect(page.getByTestId("answers")).toHaveCount(0);
  });

  test("不存在或格式不對的地點：說找不到，狀態是 404", async ({ page, request }) => {
    const missing = "/en/place?id=00000000-0000-4000-8000-999999999999";
    expect((await request.get(missing)).status()).toBe(404);
    await page.goto(missing);
    await expect(page.getByTestId("place-missing")).toBeVisible();
    await page.goto("/en/place?id=x");
    await expect(page.getByTestId("place-missing")).toBeVisible();
    expect((await request.get(`/en/place?id=${spotId(S.none)}`)).status()).toBe(200);
  });
});
