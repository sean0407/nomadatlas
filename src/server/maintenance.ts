// 資料庫維護：套用與復原結構、備份與還原。scripts/db.ts 是命令列入口，測試直接呼叫。
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Sql, Tx } from "./store";

const files = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

/** 套用、復原與還原一次只能有一個在執行 */
const exclusive = (tx: Tx) => tx`select pg_advisory_xact_lock(hashtextextended('nomadatlas-maintenance', 0))`;

/** 依序套用還沒套用過的檔案；每個檔案全部成功或全部不算 */
export async function migrate(sql: Sql, root = "db"): Promise<string[]> {
  await sql`create table if not exists public.schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  await sql`alter table public.schema_migrations enable row level security`;
  const applied: string[] = [];
  for (const f of files(path.join(root, "migrations"))) {
    await sql.begin(async (tx) => {
      await exclusive(tx);
      if ((await tx`select 1 from public.schema_migrations where name = ${f}`).length) return;
      await tx.unsafe(readFileSync(path.join(root, "migrations", f), "utf8"));
      await tx`insert into public.schema_migrations (name) values (${f})`;
      applied.push(f);
    });
  }
  return applied;
}

/** 還沒套用的結構；部署前用來擋下「程式比資料庫新」 */
export async function pending(sql: Sql, root = "db"): Promise<string[]> {
  const [t] = await sql<{ t: string | null }[]>`select to_regclass('public.schema_migrations')::text as t`;
  const done = new Set(t?.t ? (await sql<{ name: string }[]>`select name from public.schema_migrations`).map((r) => r.name) : []);
  return files(path.join(root, "migrations")).filter((f) => !done.has(f));
}

/**
 * 復原最後一次套用的結構。會刪掉那次新增的資料表與內容。
 * 先鎖住所有資料表再備份，keep 把備份存好之後才刪：備份到刪除之間不會有人寫進來。keep 失敗就什麼都不刪。
 */
export async function rollback(sql: Sql, keep: (b: Backup) => void | Promise<void>, now: Date, root = "db"): Promise<string | null> {
  return (await sql.begin(async (tx) => {
    await exclusive(tx);
    const [last] = await tx<{ name: string }[]>`select name from public.schema_migrations order by name desc limit 1`;
    if (!last) return null;
    for (const t of TABLES) await tx`lock table ${tx(`public.${t}`)} in access exclusive mode`;
    await keep(await snapshot(tx, now));
    await tx.unsafe(readFileSync(path.join(root, "rollback", last.name), "utf8"));
    await tx`delete from public.schema_migrations where name = ${last.name}`;
    return last.name;
  })) as string | null;
}

/** 順序就是還原的順序：被參照的在前面 */
export const TABLES = ["spots", "spot_syncs", "spot_introducers", "spot_invites", "spot_introductions", "spot_reports", "spot_issues", "spot_thanks", "spot_lists", "spot_list_items", "feedback", "daily_counts"] as const;

export interface Backup {
  version: 1;
  at: string;
  migrations: string[];
  tables: Record<string, unknown[]>;
}

async function snapshot(tx: Tx, now: Date): Promise<Backup> {
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) {
    const [r] = await tx<{ rows: unknown[] }[]>`select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) as rows from ${tx(`public.${t}`)} x`;
    tables[t] = r!.rows;
  }
  const m = await tx<{ name: string }[]>`select name from public.schema_migrations order by name`;
  return { version: 1, at: now.toISOString(), migrations: m.map((r) => r.name), tables };
}

/** 同一個時間點的內容，備份途中有人寫入也不會互相對不上 */
export async function backup(sql: Sql, now: Date): Promise<Backup> {
  return (await sql.begin("isolation level repeatable read read only", (tx) => snapshot(tx, now))) as Backup;
}

/** 只還原到空的資料庫，不會蓋掉現有內容 */
export async function restore(sql: Sql, b: Backup): Promise<Record<string, number>> {
  if (b.version !== 1) throw new Error("看不懂這個備份檔的版本");
  const missing = TABLES.filter((t) => !Array.isArray(b.tables?.[t]));
  if (missing.length || !Array.isArray(b.migrations)) throw new Error(`備份檔不完整，少了：${missing.join("、") || "結構版本"}`);
  return (await sql.begin(async (tx) => {
    await exclusive(tx);
    const have = (await tx<{ name: string }[]>`select name from public.schema_migrations order by name`).map((r) => r.name);
    if (JSON.stringify(have) !== JSON.stringify(b.migrations)) throw new Error("資料庫結構和備份時不同，先用同一版程式執行 migrate");
    const out: Record<string, number> = {};
    // 先鎖住，檢查完到寫入之間不會有別人寫進來
    for (const t of TABLES) await tx`lock table ${tx(`public.${t}`)} in exclusive mode`;
    for (const t of TABLES) {
      const [{ n }] = await tx<[{ n: number }]>`select count(*)::int as n from ${tx(`public.${t}`)}`;
      if (n) throw new Error(`${t} 裡已經有資料，沒有還原任何東西`);
    }
    for (const t of TABLES) {
      const rows = b.tables[t]!;
      for (let i = 0; i < rows.length; i += 500) {
        await tx`insert into ${tx(`public.${t}`)} select * from jsonb_populate_recordset(null::${tx(`public.${t}`)}, ${tx.json(rows.slice(i, i + 500) as never)})`;
      }
      out[t] = rows.length;
      const [seq] = await tx<{ s: string | null }[]>`select case when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = ${t} and column_name = 'id' and data_type = 'bigint')
        then pg_get_serial_sequence(${`public.${t}`}, 'id') end as s`;
      if (seq?.s && rows.length) {
        const [{ next }] = await tx<[{ next: string }]>`select (max(id) + 1)::text as next from ${tx(`public.${t}`)}`;
        await tx.unsafe(`alter sequence ${seq.s} restart with ${BigInt(next)}`); // 和 setval 不同，失敗時會跟著交易一起復原
      }
    }
    return out;
  })) as Record<string, number>;
}
