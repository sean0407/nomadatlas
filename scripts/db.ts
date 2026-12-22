/**
 * 資料庫維護。連線方式見 scripts/connection.ts。
 *
 *   npm run db -- migrate                  套用還沒套用的結構（db/migrations）
 *   npm run db -- status                   檢查有沒有還沒套用的結構（部署前自動執行）
 *   npm run db -- sync [--allow-shrink]    把 data/places.json 寫進資料庫
 *   npm run db -- backup                   備份成 backups/<時間>.json（不進 git）
 *   npm run db -- restore <檔案>           還原到空的資料庫
 *   npm run db -- rollback --host <主機>    復原最後一次結構變更：會刪掉那些資料表的內容。先自動備份；主機名稱要和目前連線的相同
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { backup, migrate, pending, restore, rollback, type Backup } from "../src/server/maintenance";
import type { Sql } from "../src/server/store";
import { syncPlaces } from "../src/server/sync";
import type { PlacesFile } from "../src/spots/places";
import { connect, main } from "./connection";

async function save(sql: Sql) {
  const b = await backup(sql, new Date());
  mkdirSync("backups", { recursive: true });
  const file = `backups/${b.at.replace(/[:.]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify(b), { mode: 0o600 });
  console.log(`${file}：${Object.entries(b.tables).map(([k, v]) => `${k} ${v.length}`).join("、")}`);
}

main(async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!["migrate", "status", "sync", "backup", "restore", "rollback"].includes(cmd ?? "")) throw new Error("指令：migrate、status、sync、backup、restore、rollback");
  const sql = connect();
  try {
    if (cmd === "migrate") console.log((await migrate(sql)).join("\n") || "結構已經是最新的");
    if (cmd === "status") {
      const todo = await pending(sql);
      if (todo.length) throw new Error(`資料庫還沒套用：${todo.join("、")}。先執行 npm run db -- backup 與 npm run db -- migrate`);
      console.log("結構已經是最新的");
    }
    if (cmd === "rollback") {
      if (args[0] !== "--host" || args[1] !== sql.target) throw new Error(`會刪掉這個資料庫的資料表與內容。確定的話執行：npm run db -- rollback --host ${sql.target}`);
      await save(sql);
      console.log((await rollback(sql)) ?? "沒有可以復原的");
    }
    if (cmd === "sync") {
      const f = JSON.parse(readFileSync(process.env.PLACES_FILE ?? "data/places.json", "utf8")) as PlacesFile;
      const r = await syncPlaces(sql, f, { allowShrink: args.includes("--allow-shrink") });
      console.log(`地點 ${r.spots} 個：新增 ${r.inserted}、更新 ${r.updated}、停用 ${r.deactivated}`);
    }
    if (cmd === "backup") await save(sql);
    if (cmd === "restore") {
      const r = await restore(sql, JSON.parse(readFileSync(args[0] ?? "", "utf8")) as Backup);
      console.log(Object.entries(r).map(([k, n]) => `${k} ${n}`).join("、"));
    }
  } finally {
    await sql.end();
  }
});
