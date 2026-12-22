// 產生圖示與分享圖（public/*.png）。只有改標誌或首頁標題時才需要重跑：npx tsx scripts/build-images.ts
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { getCopy } from "../src/i18n";
import { BRAND } from "../src/lib/site";

const svg = readFileSync("public/icon.svg", "utf8");
const font = readFileSync("node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2").toString("base64");
// 海圖的等深線：同一個中心、間距慢慢變大的圓
const rings = Array.from({ length: 9 }, (_, i) => `<circle cx="905" cy="330" r="${40 + i * 52 + i * i * 3}" fill="none" stroke="#bfcdcb" stroke-width="2"/>`).join("");
const spot = (x: number, y: number, c: string) => `<circle cx="${x}" cy="${y}" r="15" fill="#fff" stroke="${c}" stroke-width="5"/><circle cx="${x}" cy="${y}" r="5" fill="${c}"/>`;
const og = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:A;src:url(data:font/woff2;base64,${font});font-weight:200 800}
body{margin:0;width:1200px;height:630px;background:#f3f6f5;color:#18303f;font-family:A,"PingFang TC","Noto Sans TC",sans-serif;position:relative;overflow:hidden}
svg.map{position:absolute;inset:0}
div{position:absolute;left:72px;width:640px}
.brand{top:64px;font-size:34px;font-weight:700;display:flex;gap:14px;align-items:center}.brand svg{width:52px}
h1{margin:0;font-size:68px;line-height:1.1;font-weight:700}
p{margin:26px 0 0;font-size:46px;line-height:1.3;font-weight:600;color:#1f6b8c}
</style><svg class="map" viewBox="0 0 1200 630"><circle cx="905" cy="330" r="40" fill="#e4ecea"/>${rings}
<path d="M850 420 L985 235" stroke="#18303f" stroke-width="4" stroke-dasharray="2 12" stroke-linecap="round"/>${spot(850, 420, "#256d4f")}${spot(985, 235, "#1f6b8c")}${spot(1060, 455, "#1f6b8c")}</svg>
<div class="brand">${svg}${BRAND}</div><div style="top:205px"><h1>${getCopy("en").title}</h1><p>${getCopy("zh-tw").title}</p></div>`;

async function main() {
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL });
  const shot = async (html: string, w: number, h: number, file: string) => {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    await page.setContent(html);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `public/${file}`, omitBackground: true });
    await page.close();
  };
  for (const [file, size] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180]] as const) {
    // 蘋果裝置會自己裁圓角，底色要鋪滿
    const icon = file.startsWith("apple") ? svg.replace('rx="12"', 'rx="0"') : svg;
    await shot(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon}`, size, size, file);
  }
  await shot(og, 1200, 630, "og.png");
  await browser.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
