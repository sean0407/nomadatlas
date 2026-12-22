import type { Metadata } from "next";
import { Suspense } from "react";
import { preload } from "react-dom";
import { Finder, FinderView } from "@/components/Finder";
import { BRAND } from "@/lib/site";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: { absolute: `${t.metaTitle} | ${BRAND}` }, description: t.metaDescription, alternates: alternates(lang, "") };
}

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const lang = await localeOf(params);
  preload("/data/base.json", { as: "fetch", crossOrigin: "anonymous" });
  preload("/api/spots", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <main className="page spots">
      <Suspense fallback={<FinderView locale={lang} search="" />}>
        <Finder locale={lang} />
      </Suspense>
    </main>
  );
}
