// 資料庫連線：DATABASE_URL 優先（測試與本機），沒有就向 Neon 官方工具要（用它自己的登入）。
// 連線字串只留在這個程序的記憶體裡：不印出、不寫檔。
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import postgres from "postgres";

const NEON = ["-y", "neonctl@9"];

export function connectionString(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!existsSync(".neon")) throw new Error("還沒有設定資料庫。第一次使用先執行 npm run setup，或設定 DATABASE_URL");
  try {
    return execFileSync("npx", [...NEON, "connection-string"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch {
    throw new Error("Neon 沒有回應，或登入已經過期。執行 npx neonctl@9 auth 重新登入後再試");
  }
}

export interface Target {
  host: string;
  port: number;
  database: string;
  user: string;
}

/** 連線字串指向哪裡（不含密碼） */
export function targetOf(url: string): Target {
  const u = new URL(url);
  return { host: u.hostname, port: Number(u.port || 5432), database: decodeURIComponent(u.pathname.slice(1)), user: decodeURIComponent(u.username) };
}

/** Cloudflare 上的連線是不是同一個資料庫；少了任何一項都當作不是 */
export const sameTarget = (a: Partial<Target> | undefined, b: Target) => !!a && a.host === b.host && Number(a.port) === b.port && a.database === b.database && a.user === b.user;

/** 連線前先說明是哪一個資料庫（不含帳號密碼），避免對著錯的資料庫下指令 */
export function connect() {
  const url = connectionString();
  const { host, database } = targetOf(url);
  console.error(`資料庫：${database}（${host}，${process.env.DATABASE_URL ? "來自 DATABASE_URL" : "Neon 專案"}）`);
  return Object.assign(postgres(url, { max: 1, onnotice: () => {} }), { target: `${host}/${database}` });
}

/** 命令列入口共用：錯誤只印訊息，不印出可能含連線資訊的物件 */
export function main(run: () => Promise<void>) {
  run().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : "失敗");
    process.exit(1);
  });
}
