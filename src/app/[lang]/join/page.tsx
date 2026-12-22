import type { Metadata } from "next";
import { Join } from "@/components/Join";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";

export async function generateMetadata({ params }: PageProps<"/[lang]/join">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.join.title, description: t.metaDescription, robots: { index: false, follow: true } };
}

export default async function JoinPage({ params }: PageProps<"/[lang]/join">) {
  const lang = await localeOf(params);
  return (
    <main className="page page--narrow spots stacked">
      <Join locale={lang} />
    </main>
  );
}
