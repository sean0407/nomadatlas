import type { Metadata } from "next";
import { QuickReport } from "@/components/QuickReport";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/report">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.report.title, description: t.report.metaDescription, alternates: alternates(lang, "/report") };
}

export default async function ReportPage({ params }: PageProps<"/[lang]/report">) {
  const lang = await localeOf(params);
  return (
    <main className="page page--narrow spots stacked">
      <QuickReport locale={lang} />
    </main>
  );
}
