/**
 * 更新台北的地點清單（Overture Maps places），寫到 data/places.json。
 *
 *   npm run data:import                                      下載最新版（官方工具 uvx overturemaps，不需要帳號或金鑰）
 *   npm run data:import -- --file <檔案> --release <版本>      用已下載的 geojsonseq 檔
 *   加 --allow-shrink：地點數比目前少一半以上時仍然寫入
 *
 * 寫完後用 git diff 檢查，再送出 PR；上線時由 npm run db -- sync 寫進資料庫。
 */
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { TAIPEI_BBOX } from "../src/spots/config";
import { OVERTURE_CLI, type OvertureFeature } from "../src/spots/overture";
import { preparePlaces, type PlacesFile, type SpacesFile } from "../src/spots/places";

const args = process.argv.slice(2);
const flag = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const OUT = "data/places.json";

async function* readFeatures(file: string): AsyncGenerator<OvertureFeature> {
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    const text = line.replace(/^\u001e/, "").trim();
    if (text) yield JSON.parse(text) as OvertureFeature;
  }
}

/** 一個地點一行，git diff 才看得出改了哪些 */
function format(f: PlacesFile): string {
  const { places, landmarks, ...meta } = f;
  const rows = (xs: unknown[]) => xs.map((x) => `  ${JSON.stringify(x)}`).join(",\n");
  return `{\n${Object.entries(meta).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(",\n")},\n "landmarks": [\n${rows(landmarks)}\n ],\n "places": [\n${rows(places)}\n ]\n}\n`;
}

async function main() {
  let file = flag("--file");
  let release = flag("--release");
  if (file && !release) throw new Error("用 --file 時要一起給 --release（資料版本）");
  if (!file) {
    release ??= execFileSync("uvx", [OVERTURE_CLI, "releases", "latest"], { encoding: "utf8" }).trim();
    file = path.join(mkdtempSync(path.join(tmpdir(), "overture-")), "places.geojsonl");
    console.log(`下載 Overture ${release}，範圍 ${TAIPEI_BBOX}`);
    execFileSync("uvx", [OVERTURE_CLI, "download", `--bbox=${TAIPEI_BBOX}`, "-f", "geojsonseq", "--type=place", "-r", release, "-o", file], { stdio: ["ignore", "inherit", "inherit"] });
  }
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release!)) throw new Error(`版本格式不對：${release}`);
  const spaces = JSON.parse(readFileSync("data/spaces.json", "utf8")) as SpacesFile;
  const old = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, "utf8")) as PlacesFile) : null;
  const { missing, ...p } = await preparePlaces(readFeatures(file), spaces, new Set(old?.places.map((x) => x.id)));
  if (!p.places.length || (old && !args.includes("--allow-shrink") && p.places.length * 2 <= old.places.length)) {
    throw new Error(`這次只有 ${p.places.length} 個地點，目前有 ${old?.places.length ?? 0} 個；可能下載不完整，沒有寫入（確定要寫入時加 --allow-shrink）`);
  }
  writeFileSync(OUT, format({ release: release!, downloadedAt: statSync(file).mtime.toISOString(), ...p }));
  const had = new Set(old?.places.map((x) => x.id));
  const now = new Set(p.places.map((x) => x.id));
  console.log(`版本 ${release}｜讀入 ${p.rawCount}｜收 ${now.size}｜新增 ${[...now].filter((x) => !had.has(x)).length}｜移除 ${[...had].filter((x) => !now.has(x)).length}｜捷運站 ${p.landmarks.length}`);
  console.log("排除：", JSON.stringify(p.excluded));
  console.log("授權：", JSON.stringify(p.licences));
  if (missing.length) console.warn(`注意：data/spaces.json 裡有 ${missing.length} 個付費空間在這一版找不到，請重新比對：\n${missing.join("\n")}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
