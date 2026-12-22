/**
 * 管理工具（只在管理者的電腦執行，網站上沒有管理介面）。指令說明見 docs/operations.md。
 *
 *   npm run admin -- <指令>
 */
import { runAdmin } from "../src/server/admin";
import site from "../site.json";
import { connect, main } from "./connection";

main(async () => {
  const sql = connect();
  try {
    for (const line of await runAdmin(sql, process.argv.slice(2), { site: process.env.SITE_URL ?? site.url, now: new Date() })) console.log(line);
  } finally {
    await sql.end();
  }
});
