import type { Metadata } from "next";
import { Mine } from "@/components/Mine";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";

export async function generateMetadata({ params }: PageProps<"/[lang]/mine">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.mine.title, description: t.metaDescription, robots: { index: false, follow: true } };
}

export default async function MinePage({ params }: PageProps<"/[lang]/mine">) {
  const lang = await localeOf(params);
  return (
    <main className="page page--narrow spots stacked">
      <Mine locale={lang} />
    </main>
  );
}
