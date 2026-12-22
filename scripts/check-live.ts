// 線上檢查：只讀取，不寫入任何資料。用法：npx tsx scripts/check-live.ts <網址>
import type { Base, LivePayload } from "../src/spots/payload";
import { SECURITY_HEADERS } from "../src/server/headers";
import { main } from "./connection";

main(async () => {
  const site = process.argv[2]!.replace(/\/$/, "");
  const get = (p: string, init?: RequestInit) => fetch(site + p, { redirect: "manual", signal: AbortSignal.timeout(20_000), ...init });
  const bad: string[] = [];
  const check = (name: string, ok: boolean) => {
    console.log(`${ok ? "通過" : "失敗"}  ${name}`);
    if (!ok) bad.push(name);
  };
  for (const [lang, to] of [["zh-TW", "/zh-tw"], ["en", "/en"], ["fr", "/en"]]) {
    const r = await get("/", { headers: { "accept-language": lang! } });
    check(`首頁依語言轉址（${lang}）`, r.status === 302 && r.headers.get("location") === to);
  }
  for (const p of ["", "/report", "/mine", "/how", "/about", "/sources", "/privacy", "/terms"]) {
    for (const l of ["en", "zh-tw"]) {
      const r = await get(`/${l}${p}`);
      check(`/${l}${p}`, r.status === 200 && Object.entries(SECURITY_HEADERS).every(([k, v]) => r.headers.get(k) === v));
    }
  }
  const base = (await (await get("/data/base.json")).json()) as Base;
  check(`地點清單（${base.s.length} 個）`, base.s.length > 1000);
  const live = await get("/api/spots");
  check("讀得到回報內容", live.ok && Array.isArray(((await live.json()) as LivePayload).i));
  check("資料庫連得上", (await get("/api/health?db=1")).ok);
  const [id, name] = base.s[0]!;
  const place = await get(`/zh-tw/place?id=${id}`);
  const escaped = name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  check("地點頁標題有店名", place.status === 200 && (await place.text()).includes(`<title>${escaped}`));
  check("不存在的地點是 404", (await get("/zh-tw/place?id=00000000-0000-4000-8000-000000000000")).status === 404);
  check("不存在的頁面是 404", (await get("/zh-tw/nothing")).status === 404);
  check("別的網站不能代替使用者寫入", (await get("/api/count", { method: "POST", headers: { origin: "https://example.com", "content-type": "application/json" }, body: '{"name":"place"}' })).status === 403);
  check("地圖圖磚", (await get("/tiles/info.json")).ok && (await get("/tiles/14/13724/7014.bin")).ok);
  const sitemap = await (await get("/sitemap.xml")).text();
  check("網站地圖用的是正式網址", sitemap.includes(`${site}/en`) && !sitemap.includes("localhost"));
  if (bad.length) throw new Error(`${bad.length} 項沒有通過`);
});
