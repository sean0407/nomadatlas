import type { Metadata } from "next";
import { Sections } from "@/components/Sections";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.privacy.title, description: t.privacy.sections[0]![1][0], alternates: alternates(lang, "/privacy") };
}

export default async function PrivacyPage({ params }: PageProps<"/[lang]/privacy">) {
  const lang = await localeOf(params);
  const t = getCopy(lang).privacy;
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
