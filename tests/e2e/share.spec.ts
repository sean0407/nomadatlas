import { expect, test } from "@playwright/test";
import { noOverflow, own, url, visitor } from "./data";

test.describe("我的工作地點與分享", () => {
  test("存地點、分享、換裝置打開、只有建立者能刪除", async ({ browser }, info) => {
    const [a, b] = [own(info, 10), own(info, 11)];
    const mine = await visitor(browser, info);
    const page = await mine.newPage();
    for (const n of [a, b]) {
      await page.goto(url(n));
      await page.getByTestId("save").click();
      await expect(page.getByTestId("save")).toHaveAttribute("aria-pressed", "true");
    }
    await page.goto("/en/mine");
    await expect(page.getByTestId("my-places").getByRole("listitem")).toHaveCount(2);
    await page.getByLabel("List name").fill("<img src=x onerror=alert(1)> 測試清單");
    await page.getByTestId("create-link").click();
    const link = await page.getByTestId("share-url").inputValue();
    expect(link).toMatch(/\/en\/list#[\w-]{43}$/);
    await noOverflow(page);

    // 另一個裝置：沒有登入、沒有共用任何資料
    const friend = await visitor(browser, info);
    const other = await friend.newPage();
    let dialogs = 0;
    other.on("dialog", (d) => { dialogs++; void d.dismiss(); });
    await other.goto(link);
    await expect(other.getByTestId("list-title")).toHaveText("<img src=x onerror=alert(1)> 測試清單");
    await expect(other.getByTestId("list-places").getByRole("listitem")).toHaveCount(2);
    expect(dialogs).toBe(0);
    await expect(other.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
    const stolen = await friend.request.delete(link.replace(/\/en\/list#/, "/api/lists/"));
    expect(stolen.status()).toBe(403);
    await other.reload();
    await expect(other.getByTestId("list-places")).toBeVisible();

    await page.getByTestId("delete-link").click();
    await expect(page.getByText("The link is deleted and no longer works.")).toHaveCount(1);
    await other.reload();
    await expect(other.getByTestId("list-missing")).toContainText("doesn’t exist");
    await friend.close();
    await mine.close();
  });

  test("移除地點、空清單說明、名稱不能放網址", async ({ browser }, info) => {
    const ctx = await visitor(browser, info);
    const page = await ctx.newPage();
    await page.goto("/zh-tw/mine");
    await expect(page.getByTestId("mine-empty")).toBeVisible();
    await page.goto(url(own(info, 12), "zh-tw"));
    await page.getByTestId("save").click();
    await page.goto("/zh-tw/mine");
    await page.getByLabel("清單名稱").fill("看 https://fake.example");
    await page.getByTestId("create-link").click();
    await expect(page.getByRole("alert").filter({ hasText: "不能放網址" })).toBeVisible();
    await page.getByRole("button", { name: /^移除/ }).click();
    await expect(page.getByTestId("mine-empty")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("mine-empty")).toBeVisible();
    await ctx.close();
  });
});
