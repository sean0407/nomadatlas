// 從已經下載的圖磚（public/tiles）取出河道與湖泊，簡化成首頁點圖用的一條路徑：src/spots/water.json。
// 圖磚更新後再執行一次：npx tsx scripts/build-water.ts。資料 © OpenStreetMap 貢獻者（ODbL）。
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { FRAME_H, FRAME_W, toFrame } from "../src/spots/city";

const Z = 11;
const tx = (lon: number) => Math.floor(((lon + 180) / 360) * 2 ** Z);
const ty = (lat: number) => Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** Z);
type P = [number, number];

/** Douglas–Peucker：拿掉偏離不到 tolerance 的點 */
function simplify(ps: P[], tolerance: number): P[] {
  if (ps.length < 3) return ps;
  const [a, b] = [ps[0]!, ps.at(-1)!];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0, at = 0;
  for (let i = 1; i < ps.length - 1; i++) {
    const p = ps[i]!;
    const d = len ? Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / len : Math.hypot(p[0] - a[0], p[1] - a[1]);
    if (d > far) [far, at] = [d, i];
  }
  return far <= tolerance ? [a, b] : [...simplify(ps.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(ps.slice(at), tolerance)];
}

const area = (ps: P[]) => Math.abs(ps.reduce((s, p, i) => s + p[0] * ps[(i + 1) % ps.length]![1] - ps[(i + 1) % ps.length]![0] * p[1], 0)) / 2;
let d = "";
for (let x = tx(121.42); x <= tx(121.69); x++) {
  for (let y = ty(25.2); y <= ty(24.94); y++) {
    const file = `public/tiles/${Z}/${x}/${y}.bin`;
    if (!existsSync(file)) continue;
    const water = new VectorTile(new PbfReader(gunzipSync(readFileSync(file)))).layers.water;
    for (let i = 0; i < (water?.length ?? 0); i++) {
      const geo = water!.feature(i).toGeoJSON(x, y, Z).geometry;
      const polygons = geo.type === "Polygon" ? [geo.coordinates] : geo.type === "MultiPolygon" ? geo.coordinates : [];
      for (const rings of polygons) {
        for (const ring of rings) {
          const ps = simplify(ring.map(([lon, lat]) => toFrame({ lon: lon!, lat: lat! })), 5);
          if (ps.length > 3 && area(ps) > 1500 && ps.some(([px, py]) => px > -700 && px < 2200 && py > -300 && py < 1900)) d += `M${ps.slice(0, -1).map((p) => p.join(" ")).join("L")}Z`;
        }
      }
    }
  }
}
writeFileSync("src/spots/water.json", JSON.stringify({ d }) + "\n");
console.log(`河道 ${(d.length / 1024).toFixed(1)} KB，畫面 ${FRAME_W}×${FRAME_H}`);
