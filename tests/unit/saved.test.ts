/** 我的工作地點：瀏覽器不讓存資料時，這次瀏覽仍要記得全部；內容壞掉時不當掉。 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const store = new Map<string, string>();
let blockRead = false;
let blockWrite: (key: string) => boolean = () => false;

async function load() {
  vi.resetModules();
  return import("@/components/saved");
}
beforeEach(() => {
  store.clear();
  blockRead = false;
  blockWrite = () => false;
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => { if (blockRead) throw new Error("blocked"); return store.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (blockWrite(k)) throw new Error("full"); store.set(k, v); },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("儲存地點", () => {
  it.each([["完全停用", true], ["讀得到但寫不進去", false]])("%s：連續存兩個都還在", async (_n, read) => {
    blockWrite = () => true;
    blockRead = read;
    const { places, togglePlace } = await load();
    togglePlace({ id: id(1), name: "虛構一" });
    togglePlace({ id: id(2), name: "虛構二" });
    expect(places.get().map((p) => p.id)).toEqual([id(1), id(2)]);
    togglePlace({ id: id(1), name: "虛構一" });
    expect(places.get().map((p) => p.id)).toEqual([id(2)]);
  });
  it("地點存不進去、連結存得進去時，「沒有存到」的說明不會消失", async () => {
    blockWrite = (k) => k === "nomadatlas:places";
    const { isStored, links, togglePlace } = await load();
    togglePlace({ id: id(1), name: "虛構一" });
    links.update((now) => now);
    expect(isStored()).toBe(false);
    blockWrite = () => false;
    togglePlace({ id: id(2), name: "虛構二" });
    expect(isStored()).toBe(true);
  });
  it("另一個分頁剛存的不會被蓋掉；內容壞掉當作沒有", async () => {
    const { places, togglePlace } = await load();
    togglePlace({ id: id(1), name: "虛構一" });
    store.set("nomadatlas:places", JSON.stringify([{ id: id(1), name: "虛構一" }, { id: id(3), name: "另一個分頁" }]));
    togglePlace({ id: id(2), name: "虛構二" });
    expect(places.get().map((p) => p.id)).toEqual([id(1), id(3), id(2)]);
    store.set("nomadatlas:places", "{壞掉");
    togglePlace({ id: id(4), name: "虛構四" });
    expect(places.get().map((p) => p.id)).toEqual([id(4)]);
  });
});

describe("地點資料載入", () => {
  const base = { release: "test", s: { id: Buffer.from(id(1).replace(/-/g, ""), "hex").toString("base64"), name: ["虛構一"], c: [0], d: [4], lat: [2500000], lon: [12150000] }, p: {}, o: {}, m: [] };
  const live = (x: string[] = []) => ({ f: {}, h: {}, i: [], q: {}, x });

  it("載入途中有寫入：馬上再抓一次，不留著舊資料", async () => {
    vi.resetModules();
    const { loadedSpots, markSpotsStale } = await import("@/components/useSpots");
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      if (u.startsWith("/data")) return Response.json(base);
      asked.push(u);
      if (asked.length > 1) return Response.json(live([id(1)]));
      markSpotsStale();
      return Response.json(live());
    });
    expect((await loadedSpots())!.spots).toEqual([]);
    expect(asked).toEqual(["/api/spots", "/api/spots?fresh=1"]);
  });
  it("回報的內容讀不到：照樣有地點清單", async () => {
    vi.resetModules();
    const { loadedSpots } = await import("@/components/useSpots");
    vi.stubGlobal("fetch", async (u: string) => (u.startsWith("/data") ? Response.json(base) : new Response(null, { status: 503 })));
    expect((await loadedSpots())!.spots.map((s) => s.name)).toEqual(["虛構一"]);
  });
  it("地點清單讀不到：說得出是失敗", async () => {
    vi.resetModules();
    const { loadedSpots } = await import("@/components/useSpots");
    vi.stubGlobal("fetch", async (u: string) => (u.startsWith("/data") ? new Response(null, { status: 500 }) : Response.json(live())));
    expect(await loadedSpots()).toBeNull();
  });
});
