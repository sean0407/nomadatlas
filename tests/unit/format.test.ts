import { expect, it } from "vitest";
import { absoluteDate } from "@/lib/format";

it("回報日期用台北的日期；官網查證日照寫的顯示", () => {
  expect(absoluteDate("2026-12-22T23:30:00.000Z", "en")).toBe("Dec 23, 2026");
  expect(absoluteDate("2026-12-22", "en")).toBe("Dec 22, 2026");
});
