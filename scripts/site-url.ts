// 把 Cloudflare 給的免費網址寫進 site.json。已經設定過（例如自己的網域）就不動。
import { readFileSync, writeFileSync } from "node:fs";
import { cloudflare } from "./cloudflare";
import { main } from "./connection";

const FILE = "site.json";

main(async () => {
  const { url } = JSON.parse(readFileSync(FILE, "utf8")) as { url: string };
  if (!url.startsWith("http://localhost")) return console.log(`網址：${url}`);
  const name = /"name": "([a-z0-9-]+)"/.exec(readFileSync("wrangler.jsonc", "utf8"))?.[1];
  const r = await cloudflare()<{ subdomain: string } | null>("GET", "/workers/subdomain").catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : "Cloudflare 沒有回應");
    return null;
  });
  if (!name || !r?.subdomain) throw new Error("這個 Cloudflare 帳號還沒有 workers.dev 網址。到 https://dash.cloudflare.com 打開「Workers & Pages」頁，它會自動建立；再執行一次 npm run setup");
  const next = `https://${name}.${r.subdomain}.workers.dev`;
  writeFileSync(FILE, `${JSON.stringify({ url: next }).replace('{"url":', '{ "url": ').replace("}", " }")}\n`);
  console.log(`網址：${next}`);
});
