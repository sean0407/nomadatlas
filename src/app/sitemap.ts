import type { MetadataRoute } from "next";
import { HTML_LANG, LOCALES } from "@/i18n/locales";
import { INDEXED_PATHS, siteUrl } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  return INDEXED_PATHS.flatMap((p) => LOCALES.map((l) => ({ url: `${base}/${l}${p}`, alternates: { languages: Object.fromEntries(LOCALES.map((x) => [HTML_LANG[x], `${base}/${x}${p}`])) } })));
}
