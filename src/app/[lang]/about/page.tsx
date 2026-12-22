import type { Metadata } from "next";
import { Feedback } from "@/components/Feedback";
import { Sections } from "@/components/Sections";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/about">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.about.title, description: t.about.lede, alternates: alternates(lang, "/about") };
}

export default async function AboutPage({ params }: PageProps<"/[lang]/about">) {
  const lang = await localeOf(params);
  const t = getCopy(lang).about;
  return (
    <main className="page page--narrow spots how">
      <div className="page-title">
        <h1>{t.title}</h1>
        <p className="lede">{t.lede}</p>
      </div>
      <Sections items={t.sections} />
      <Feedback locale={lang} />
    </main>
  );
}
