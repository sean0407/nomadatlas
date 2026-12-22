/**
 * 資料庫維護。連線方式見 scripts/connection.ts。
 *
 *   npm run db -- migrate                  套用還沒套用的結構（db/migrations）
 *   npm run db -- sync [--allow-shrink]    把 data/places.json 寫進資料庫
 *   npm run db -- backup                   備份成 backups/<時間>.json（不進 git）
 *   npm run db -- restore <檔案>           還原到空的資料庫
 *   npm run db -- rollback --yes           復原最後一次結構變更（會刪掉那些資料表的內容；先備份）
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { backup, migrate, restore, rollback, type Backup } from "../src/server/maintenance";
import { syncPlaces } from "../src/server/sync";
import type { PlacesFile } from "../src/spots/places";
import { connect, main } from "./connection";

main(async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!["migrate", "sync", "backup", "restore", "rollback"].includes(cmd ?? "")) throw new Error("指令：migrate、sync、backup、restore、rollback");
  if (cmd === "rollback" && !args.includes("--yes")) throw new Error("會刪掉資料表與裡面的內容，無法復原。先執行 backup，確定後加上 --yes");
  const sql = connect();
  try {
    if (cmd === "migrate") console.log((await migrate(sql)).join("\n") || "結構已經是最新的");
    if (cmd === "rollback") console.log((await rollback(sql)) ?? "沒有可以復原的");
    if (cmd === "sync") {
      const f = JSON.parse(readFileSync(process.env.PLACES_FILE ?? "data/places.json", "utf8")) as PlacesFile;
      const r = await syncPlaces(sql, f, { allowShrink: args.includes("--allow-shrink") });
      console.log(`地點 ${r.spots} 個：新增 ${r.inserted}、更新 ${r.updated}、停用 ${r.deactivated}`);
    }
    if (cmd === "backup") {
      const b = await backup(sql, new Date());
      mkdirSync("backups", { recursive: true });
      const file = `backups/${b.at.replace(/[:.]/g, "-")}.json`;
      writeFileSync(file, JSON.stringify(b), { mode: 0o600 });
      console.log(`${file}：${Object.entries(b.tables).map(([k, v]) => `${k} ${v.length}`).join("、")}`);
    }
    if (cmd === "restore") {
      const r = await restore(sql, JSON.parse(readFileSync(args[0] ?? "", "utf8")) as Backup);
      console.log(Object.entries(r).map(([k, n]) => `${k} ${n}`).join("、"));
    }
  } finally {
    await sql.end();
  }
});
