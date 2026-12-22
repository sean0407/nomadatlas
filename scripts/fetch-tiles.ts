/**
 * 更新台北的街道底圖（Protomaps 每日建置的 OpenStreetMap 圖磚），寫到 public/tiles/。
 *
 *   npx tsx scripts/fetch-tiles.ts <日期，例如 20261220>
 *
 * 只取台北範圍、縮放 10 到 14，並拿掉用不到的圖層（建築、店家）。資料是 OpenStreetMap，授權 ODbL，
 * 畫面上一定要標示「© OpenStreetMap」。檔案以 gzip 存放，瀏覽器端解壓縮（見 src/components/StreetMap.tsx）。
 */
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { PMTiles } from "pmtiles";
import { TAIPEI_BBOX } from "../src/spots/config";
import { keepLayers } from "../src/spots/tiles";

const OUT = "public/tiles";
const [MIN_ZOOM, MAX_ZOOM] = [10, 14];
const LAYERS = new Set(["water", "landuse", "landcover", "roads", "places"]);

const tileX = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat: number, z: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};

async function main() {
  const date = process.argv[2];
  if (!date || !/^\d{8}$/.test(date)) throw new Error("要給 Protomaps 建置日期，例如 20261220（清單見 https://maps.protomaps.com/builds/）");
  const [west, south, east, north] = TAIPEI_BBOX.split(",").map(Number) as [number, number, number, number];
  const source = new PMTiles(`https://build.protomaps.com/${date}.pmtiles`);
  const tiles: [number, number, number][] = [];
  for (let z = MIN_ZOOM; z <= MAX_ZOOM; z++) {
    for (let x = tileX(west, z); x <= tileX(east, z); x++) for (let y = tileY(north, z); y <= tileY(south, z); y++) tiles.push([z, x, y]);
  }
  const files: [string, Buffer][] = [];
  for (let i = 0; i < tiles.length; i += 8) {
    await Promise.all(tiles.slice(i, i + 8).map(async ([z, x, y]) => {
      const t = await source.getZxy(z, x, y);
      if (!t) return;
      const small = keepLayers(new Uint8Array(t.data), LAYERS);
      if (small.length) files.push([`${z}/${x}/${y}.bin`, gzipSync(small, { level: 9 })]);
    }));
  }
  if (files.length < tiles.length / 2) throw new Error(`只拿到 ${files.length}／${tiles.length} 張，沒有寫入`);
  // 全部拿到了才換掉舊的；舊檔都是這支腳本產生的，git 裡也有
  mkdirSync(OUT, { recursive: true });
  for (const f of readdirSync(OUT)) if (/^\d+$/.test(f) && statSync(path.join(OUT, f)).isDirectory()) rmSync(path.join(OUT, f), { recursive: true });
  for (const [name, data] of files) {
    mkdirSync(path.dirname(path.join(OUT, name)), { recursive: true });
    writeFileSync(path.join(OUT, name), data);
  }
  writeFileSync(path.join(OUT, "info.json"), `${JSON.stringify({ source: "OpenStreetMap via Protomaps", licence: "ODbL-1.0", build: date, bounds: [west, south, east, north], minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM })}\n`);
  console.log(`寫入 ${files.length} 張，共 ${(files.reduce((n, f) => n + f[1].length, 0) / 1e6).toFixed(1)} MB`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
