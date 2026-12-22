// 建置前產生靜態資料：地點清單、地址分檔、安全標頭，並複製地圖程式。產生的檔案不進 git。
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { PlacesFile, SpacesFile } from "../src/spots/places";
import { buildBase, buildChunks } from "../src/spots/payload";
import { SECURITY_HEADERS } from "../src/server/headers";

const read = <T>(p: string) => JSON.parse(readFileSync(p, "utf8")) as T;
// 測試用虛構地點時指定其他檔案
const places = read<PlacesFile>(process.env.PLACES_FILE ?? "data/places.json");
const spaces = read<SpacesFile>(process.env.SPACES_FILE ?? "data/spaces.json");

mkdirSync("public/data/place", { recursive: true });
mkdirSync("public/vendor", { recursive: true });
writeFileSync("public/data/base.json", JSON.stringify(buildBase(places, spaces.operators)));
for (const [k, chunk] of Object.entries(buildChunks(places))) writeFileSync(`public/data/place/${k}.json`, JSON.stringify(chunk));
copyFileSync("node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs", "public/vendor/maplibre-gl-worker.mjs");

const lines = (h: Record<string, string>) => Object.entries(h).map(([k, v]) => `  ${k}: ${v}`);
writeFileSync("public/_headers", [
  "/*", ...lines(SECURITY_HEADERS),
  "/_next/static/*", "  Cache-Control: public, max-age=31536000, immutable",
  "/tiles/*", "  Cache-Control: public, max-age=604800",
  "",
].join("\n"));
console.log(`地點 ${places.places.length} 個，版本 ${places.release}`);
