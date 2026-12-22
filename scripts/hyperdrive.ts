// 建立 Cloudflare 到資料庫的連線（只需要做一次），並把編號寫進 wrangler.jsonc。可以重複執行。
// 用 Cloudflare 的 API 直接建立：密碼與登入權杖只在這個程序的記憶體裡，不放進命令列參數、不印出、不寫檔。
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { connectionString, main } from "./connection";

const FILE = "wrangler.jsonc";
const EMPTY = "0".repeat(32);
const NAME = "nomadatlas";

const wrangler = (...args: string[]) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

interface Reply<T> {
  success: boolean;
  errors: { code: number; message: string }[];
  result: T;
}
interface Config {
  id: string;
  name: string;
  caching?: { disabled?: boolean };
}

main(async () => {
  const file = readFileSync(FILE, "utf8");
  if (!file.includes(EMPTY)) return console.log("連線已經建立過");
  const { accounts = [] } = JSON.parse(wrangler("whoami", "--json")) as { accounts?: { id: string; name: string }[] };
  const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? (accounts.length === 1 ? accounts[0]!.id : undefined);
  if (!account) throw new Error(`這個登入有 ${accounts.length} 個 Cloudflare 帳號，請用 CLOUDFLARE_ACCOUNT_ID 指定要用哪一個`);
  const token = wrangler("auth", "token").split("\n").pop()!.trim();

  const call = async <T>(method: string, body?: unknown): Promise<T> => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/hyperdrive/configs`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000),
    });
    const r = (await res.json()) as Reply<T>;
    // 只留錯誤代碼：訊息可能引用送出的內容
    if (!r.success) throw new Error(`Cloudflare 沒有接受（HTTP ${res.status}，代碼 ${r.errors.map((e) => e.code).join("、") || "不明"}）`);
    return r.result;
  };

  // 上次建立成功、但還沒寫進設定檔就中斷：直接沿用，不重複建立
  let config = (await call<Config[]>("GET")).find((c) => c.name === NAME);
  if (config && !config.caching?.disabled) throw new Error(`Cloudflare 裡已有同名的連線，但查詢快取是開的，剛回報的內容會看不到。請到 Cloudflare 關掉 ${NAME} 的快取後再執行`);
  if (!config) {
    const u = new URL(connectionString());
    config = await call<Config>("POST", {
      name: NAME,
      origin: { scheme: "postgresql", host: u.hostname, port: Number(u.port || 5432), database: decodeURIComponent(u.pathname.slice(1)), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password) },
      caching: { disabled: true },
    });
  }
  if (!/^[0-9a-f]{32}$/.test(config.id)) throw new Error("Cloudflare 回傳的編號格式不對");
  writeFileSync(FILE, file.replace(EMPTY, config.id));
  console.log("連線已建立，編號已寫進 wrangler.jsonc");
});
