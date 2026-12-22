/** 瀏覽器端的寫入：一定會有結果，而且一個一個來。 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { send } from "@/components/api";

afterEach(() => vi.unstubAllGlobals());

describe("寫入排隊", () => {
  it("拿不到跨分頁的鎖時照樣送出，不會一直停在送出中", async () => {
    vi.stubGlobal("navigator", { locks: { request: async () => { throw new DOMException("denied", "SecurityError"); } } });
    const fetch = vi.fn(async () => Response.json({ done: true }));
    vi.stubGlobal("fetch", fetch);
    expect(await send("POST", "/api/x", {})).toEqual({ ok: true, data: { done: true } });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("前一個還沒完成就不送下一個；前一個失敗也不影響下一個", async () => {
    vi.stubGlobal("navigator", {});
    let running = 0;
    let most = 0;
    let n = 0;
    vi.stubGlobal("fetch", async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      if (++n === 1) throw new TypeError("offline");
      return Response.json({ n });
    });
    const all = await Promise.all([1, 2, 3].map(() => send("POST", "/api/x", {})));
    expect(all).toEqual([{ ok: false, error: "network" }, { ok: true, data: { n: 2 } }, { ok: true, data: { n: 3 } }]);
    expect(most).toBe(1);
  });
});
