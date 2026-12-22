// Cloudflare Worker：只處理 /api、首頁的語言轉址，以及地點頁的標題。其他檔案由靜態檔服務直接送出，不會執行到這裡。
import postgres from "postgres";
import { getCopy } from "@/i18n";
import { isLocale, pickLocale, type Locale } from "@/i18n/locales";
import { BRAND } from "@/lib/site";
import { handleApi } from "@/server/api";
import { SECURITY_HEADERS } from "@/server/headers";
import { network, type Limit } from "@/server/http";
import type { Sql } from "@/server/store";
import { isSpotId } from "@/spots/config";
import type { PlaceChunk } from "@/spots/payload";

interface Env {
  ASSETS: Fetcher;
  HYPERDRIVE: Hyperdrive;
  LIMIT_READ: RateLimit;
  LIMIT_FRESH: RateLimit;
  LIMIT_WRITE: RateLimit;
  LIMIT_JOIN: RateLimit;
  LIMIT_COUNT: RateLimit;
  /** 只有自動測試會設：讓每個測試當成不同的訪客（見 tests/e2e）。正式設定檔裡沒有 */
  TEST_MODE?: string;
}

const LIMITERS = { read: "LIMIT_READ", fresh: "LIMIT_FRESH", write: "LIMIT_WRITE", join: "LIMIT_JOIN", count: "LIMIT_COUNT" } as const satisfies Record<Limit, keyof Env>;

function withHeaders(res: Response, extra: Record<string, string> = {}): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries({ ...SECURITY_HEADERS, ...extra })) out.headers.set(k, v);
  return out;
}

async function api(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  let sql: Sql | null = null;
  try {
    return await handleApi(req, {
      now: new Date(),
      // Hyperdrive 負責保留連線；fetch_types 關掉可以少一次往返（程式沒有用到陣列參數）
      sql: () => (sql ??= postgres(env.HYPERDRIVE.connectionString, { max: 5, fetch_types: false, connect_timeout: 10, onnotice: () => {} })),
      async limited(kind) {
        // IP 只用來計算頻率，不存進資料庫，也不寫進記錄
        const who = (env.TEST_MODE === "1" && req.headers.get("x-test-visitor")) || network(req.headers.get("cf-connecting-ip") ?? "unknown");
        return !(await env[LIMITERS[kind]].limit({ key: who })).success;
      },
    });
  } finally {
    const open = sql as Sql | null;
    if (open) ctx.waitUntil(open.end({ timeout: 5 }));
  }
}

/** 地點頁是同一個靜態頁，這裡把店名放進標題，分享出去才看得到是哪裡 */
async function place(req: Request, env: Env, url: URL, locale: Locale): Promise<Response> {
  const page = await env.ASSETS.fetch(req);
  const id = url.searchParams.get("id");
  if (!page.ok || !(page.headers.get("content-type") ?? "").includes("text/html")) return page;
  const chunk = isSpotId(id) ? await env.ASSETS.fetch(new URL(`/data/place/${id[0]}.json`, url)) : null;
  const found = chunk?.ok ? ((await chunk.json()) as PlaceChunk).p[id!] : undefined;
  const t = getCopy(locale);
  const name = found ? (locale === "en" ? found[3] ?? found[0] : found[0]) : t.place.notFound;
  const title = `${name} | ${BRAND}`;
  const set = (value: string) => ({ element: (e: Element) => void e.setAttribute("content", value) });
  const out = new HTMLRewriter()
    .on("title", { element: (e) => void e.setInnerContent(title) })
    .on('meta[property="og:title"]', set(title))
    .on('meta[name="twitter:title"]', set(title))
    .transform(new Response(page.body, { // 沒有 id 的是瀏覽器預先載入頁面外殼，不是找不到地點
      status: found || id === null ? 200 : 404, headers: page.headers }));
  // 內容和檔案不同了，不能沿用檔案的 ETag
  out.headers.delete("etag");
  return withHeaders(out, { "Cache-Control": "no-cache" });
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) return withHeaders(await api(req, env, ctx));
    if (url.pathname === "/") {
      const locale = pickLocale(req.headers.get("accept-language"));
      return withHeaders(new Response(null, { status: 302, headers: { Location: `/${locale}${url.search}` } }), { "Cache-Control": "no-store", Vary: "Accept-Language" });
    }
    const m = /^\/([a-z-]+)\/place\/?$/.exec(url.pathname);
    if (m && isLocale(m[1]!) && (req.method === "GET" || req.method === "HEAD")) return place(req, env, url, m[1]);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
