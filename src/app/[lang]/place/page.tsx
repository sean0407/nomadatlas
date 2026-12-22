import type { Metadata } from "next";
import { Suspense } from "react";
import { PlacePage } from "@/components/PlacePage";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";

export async function generateMetadata({ params }: PageProps<"/[lang]/place">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.place.facts, description: t.metaDescription, robots: { index: false, follow: true } };
}

export default async function PlaceRoute({ params }: PageProps<"/[lang]/place">) {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return (
    <main className="page page--narrow spots spot">
      <Suspense fallback={<p role="status" className="spot__wait">{t.results.loading}</p>}>
        <PlacePage locale={lang} />
      </Suspense>
    </main>
  );
}
