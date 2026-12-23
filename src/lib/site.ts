// 品牌名稱、網址與搜尋引擎相關設定
import { HTML_LANG, LOCALES, type Locale } from "@/i18n/locales";

export const BRAND = "NomadAtlas";
export const REPO = "https://github.com/sean0407/nomadatlas";

/** 建置時由 SITE_URL 決定（scripts/deploy.sh 會帶入） */
export function siteUrl(): string {
  return (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/** 標準網址與雙語標記 */
export function alternates(locale: Locale, path = "") {
  const languages: Record<string, string> = {};
  for (const l of LOCALES) languages[HTML_LANG[l]] = `${siteUrl()}/${l}${path}`;
  languages["x-default"] = `${siteUrl()}/en${path}`;
  return { canonical: `${siteUrl()}/${locale}${path}`, languages };
}

/** 給搜尋引擎的頁面；其他頁面（個人清單、介紹者、分享清單）都不收錄 */
export const INDEXED_PATHS = ["", "/meeting-rooms", "/how", "/about", "/sources", "/privacy", "/terms"] as const;
