import type { Metadata } from "next";
import { Sections } from "@/components/Sections";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/terms">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.terms.title, description: t.terms.sections[0]![1][0], alternates: alternates(lang, "/terms") };
}

export default async function TermsPage({ params }: PageProps<"/[lang]/terms">) {
  const lang = await localeOf(params);
  const t = getCopy(lang).terms;
  return (
    <main className="page page--narrow spots how">
      <div className="page-title">
        <h1>{t.title}</h1>
        <p className="lede">{t.updated}</p>
      </div>
      <Sections items={t.sections} />
    </main>
  );
}
