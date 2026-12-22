// API 的共同防護：同源檢查、大小與格式、頻率限制、裝置 cookie、不洩漏細節的錯誤處理。
import type { Sql } from "./store";
import { isToken, newToken } from "./tokens";

const MAX_BODY = 8192;
export const DEVICE_COOKIE = "spots_device";
export const INTRODUCER_COOKIE = "spots_introducer";
const YEAR = 365 * 86_400;

/** read 讀取；write 一般寫入；join 用邀請換身分；count 使用次數 */
export type Limit = "read" | "write" | "join" | "count";

export interface Context {
  /** 需要資料庫時才連線 */
  sql: () => Sql;
  /** 回傳 true 代表超過頻率限制 */
  limited: (kind: Limit) => Promise<boolean>;
  now: Date;
}

export const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export function ok(body: unknown, setCookies: (string | null)[] = [], status = 200): Response {
  const res = Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  for (const c of setCookies) if (c) res.headers.append("Set-Cookie", c);
  return res;
}

export function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      return isToken(v) ? v : null;
    }
  }
  return null;
}

const LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])$/;

/** 只有本機開發可以不加 Secure */
export function cookie(req: Request, name: string, value: string, maxAge = YEAR): string {
  return `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${LOCAL.test(new URL(req.url).hostname) ? "" : "; Secure"}`;
}

/** 這個瀏覽器的裝置權杖；第一次寫入時才建立 */
export function device(req: Request): { token: string; setCookie: string | null } {
  const existing = readCookie(req, DEVICE_COOKIE);
  if (existing) return { token: existing, setCookie: null };
  const token = newToken();
  return { token, setCookie: cookie(req, DEVICE_COOKIE, token) };
}

/** 別的網站不能替使用者送出寫入（瀏覽器的 POST／DELETE 一定會帶 Origin） */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    return new URL(origin).host === new URL(req.url).host;
  } catch {
    return false;
  }
}

export async function readBody(req: Request): Promise<Record<string, unknown> | Response> {
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return fail(415, "json_only");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return fail(413, "too_large");
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel();
      return fail(413, "too_large");
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  try {
    const x: unknown = JSON.parse(new TextDecoder().decode(all));
    return x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : fail(400, "bad_input");
  } catch {
    return fail(400, "bad_input");
  }
}

/** 錯誤只記代碼，不記請求內容（裡面可能有座標或權杖） */
export function errorCode(e: unknown): string {
  return e && typeof e === "object" && "code" in e ? String(e.code) : e instanceof Error ? e.name : "unknown";
}
