import { notFound } from "next/navigation";
import { isLocale, type Locale } from "./locales";

/** 網址裡的語言；不認得就是 404 */
export async function localeOf(params: Promise<{ lang: string }>): Promise<Locale> {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return lang;
}
