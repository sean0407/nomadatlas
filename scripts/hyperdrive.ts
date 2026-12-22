// 建立 Cloudflare 到資料庫的連線（只需要做一次），並把編號寫進 wrangler.jsonc。
// 連線字串直接交給 Cloudflare 官方工具，不印出、不寫檔。關掉查詢快取：剛回報的內容要馬上看得到。
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { connectionString, main } from "./connection";

const FILE = "wrangler.jsonc";
const EMPTY = "0".repeat(32);

main(async () => {
  const config = readFileSync(FILE, "utf8");
  if (!config.includes(EMPTY)) return console.log("連線已經建立過");
  const url = connectionString();
  const r = spawnSync("npx", ["wrangler", "hyperdrive", "create", "nomadatlas", "--caching-disabled", `--connection-string=${url}`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const hide = (s: string) => s.replaceAll(url, "（已隱藏）").replace(/postgres(?:ql)?:\/\/\S+/g, "（已隱藏）");
  const id = /"?id"?\s*[:=]\s*"([0-9a-f]{32})"/.exec(r.stdout)?.[1];
  if (r.status !== 0 || !id) throw new Error(`沒有建立成功：\n${hide(r.stderr || r.stdout).slice(0, 2000)}`);
  writeFileSync(FILE, config.replace(EMPTY, id));
  console.log("連線已建立，編號已寫進 wrangler.jsonc");
});
