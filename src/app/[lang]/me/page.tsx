import type { Metadata } from "next";
import { Me } from "@/components/Me";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";

export async function generateMetadata({ params }: PageProps<"/[lang]/me">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.me.metaTitle, description: t.metaDescription, robots: { index: false, follow: true } };
}

export default async function MePage({ params }: PageProps<"/[lang]/me">) {
  const lang = await localeOf(params);
  return (
    <main className="page page--narrow spots stacked">
      <Me locale={lang} />
    </main>
  );
}
