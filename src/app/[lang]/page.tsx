import type { Metadata } from "next";
import { Suspense } from "react";
import { preload } from "react-dom";
import { Finder, FinderView } from "@/components/Finder";
import { ResultsSkeleton } from "@/components/Results";
import { BRAND } from "@/lib/site";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: { absolute: `${t.metaTitle} | ${BRAND}` }, description: t.metaDescription, alternates: alternates(lang, "") };
}

/**
 * 靜態頁不知道查詢字串。直接打開結果連結時，在畫出第一個畫面之前就把表單換成結果的載入樣子，
 * 才不會先閃一下首頁再跳走（"me" 重新整理後位置就沒有了，所以仍然是首頁）。
 */
const BOOT = `{const n=new URLSearchParams(location.search).get("near");if(n&&n!=="me")document.documentElement.dataset.results=""}`;

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const lang = await localeOf(params);
  preload("/data/base.json", { as: "fetch", crossOrigin: "anonymous" });
  preload("/api/spots", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <main className="page">
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      <Suspense fallback={<><div className="boot-form"><FinderView locale={lang} search="" /></div><div className="boot-results"><ResultsSkeleton locale={lang} /></div></>}>
        <Finder locale={lang} />
      </Suspense>
    </main>
  );
}
