import type { Metadata } from "next";
import { SharedList } from "@/components/SharedList";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";

export async function generateMetadata({ params }: PageProps<"/[lang]/list">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.list.title, description: t.metaDescription, robots: { index: false, follow: true } };
}

export default async function ListPage({ params }: PageProps<"/[lang]/list">) {
  const lang = await localeOf(params);
  return (
    <main className="page page--narrow spots stacked">
      <SharedList locale={lang} />
    </main>
  );
}
