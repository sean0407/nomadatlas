// 顯示用的格式化。數字一律依介面語言格式化，不改變數值。
import { INTL_LOCALE, type Locale } from "@/i18n/locales";
import { TIMEZONE } from "@/spots/config";

export function formatNumber(n: number, locale: Locale, digits = 0): string {
  return new Intl.NumberFormat(INTL_LOCALE[locale], { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);
}

/** 只有日期的（官網查證日）照寫的顯示；有時間的（回報時間）換成台北的日期 */
export function absoluteDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { year: "numeric", month: "short", day: "numeric", timeZone: iso.includes("T") ? TIMEZONE : "UTC" }).format(new Date(iso));
}
