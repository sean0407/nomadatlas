export const LOCALES = ["en", "zh-tw"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

/** <html lang> 與 hreflang 用的語言標記 */
export const HTML_LANG: Record<Locale, string> = { en: "en", "zh-tw": "zh-Hant-TW" };
/** Intl 格式化用 */
export const INTL_LOCALE: Record<Locale, string> = { en: "en-US", "zh-tw": "zh-TW" };

export function isLocale(x: string): x is Locale {
  return (LOCALES as readonly string[]).includes(x);
}

/** 依瀏覽器的 Accept-Language 選介面語言：中文用繁體中文，其他用英文 */
export function pickLocale(acceptLanguage: string | null | undefined): Locale {
  const langs = (acceptLanguage ?? "")
    .split(",")
    .map((part, i) => {
      const [tag, ...params] = part.trim().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.trim().slice(2) ?? "1");
      return { tag: tag!.trim().toLowerCase(), q: Number.isFinite(q) ? q : 0, i };
    })
    .filter((l) => l.tag && l.tag !== "*" && l.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  return langs[0] ? (/^zh\b/.test(langs[0].tag) ? "zh-tw" : "en") : DEFAULT_LOCALE;
}
