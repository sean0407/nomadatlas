// Cloudflare 的 API，用 wrangler 自己的登入。登入權杖只留在這個程序的記憶體裡：不印出、不寫檔。
import { execFileSync } from "node:child_process";

const wrangler = (...args: string[]) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

interface Reply<T> {
  success: boolean;
  errors?: { code: number; message: string }[];
  result: T;
}

/** 回傳呼叫帳號底下 API 的函式；path 例如 /hyperdrive/configs */
export function cloudflare() {
  const { accounts = [] } = JSON.parse(wrangler("whoami", "--json")) as { accounts?: { id: string; name: string }[] };
  const account = process.env.CLOUDFLARE_ACCOUNT_ID ?? (accounts.length === 1 ? accounts[0]!.id : undefined);
  if (!account) throw new Error(`這個登入有 ${accounts.length} 個 Cloudflare 帳號，請用 CLOUDFLARE_ACCOUNT_ID 指定要用哪一個`);
  const token = wrangler("auth", "token").split("\n").pop()!.trim();
  return async <T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}${path}`, {
      method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(30_000),
    });
    const r = (await res.json()) as Reply<T>;
    // 只留錯誤代碼：訊息可能引用送出的內容
    if (!r.success) throw new Error(`Cloudflare 沒有接受（HTTP ${res.status}，代碼 ${(r.errors ?? []).map((e) => e.code).join("、") || "不明"}）`);
    return r.result;
  };
}
