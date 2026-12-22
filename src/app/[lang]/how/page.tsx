import type { Metadata } from "next";
import { FactMark } from "@/components/Fact";
import { RULES } from "@/spots/config";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/how">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.how.title, description: t.how.lede, alternates: alternates(lang, "/how") };
}

export default async function HowPage({ params }: PageProps<"/[lang]/how">) {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  const km = RULES.searchRadii.map((m) => `${m / 1000} km`);
  const words = [
    ["confirmed", t.how.confirmed(RULES.onSiteMeters)],
    ["mentioned", t.how.mentioned],
    ["stale", t.how.stale(RULES.staleDays)],
    ["conflict", t.how.conflict],
    ["none", t.how.none],
  ] as const;
  return (
    <main className="page page--narrow spots how">
      <div className="page-title">
        <h1>{t.how.title}</h1>
        <p className="lede">{t.how.lede}</p>
      </div>
      <section>
        <h2>{t.how.choiceTitle}</h2>
        <ul>{t.how.choice({ buffer: RULES.meetingBufferMinutes, walk: RULES.splitMaxMeters }).map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <section>
        <h2>{t.how.orderTitle}</h2>
        <ol>{t.how.order(km).map((x) => <li key={x}>{x}</li>)}</ol>
      </section>
      <section>
        <h2>{t.how.words}</h2>
        <dl className="sfacts">
          {words.map(([k, text]) => (
            <div className="sfact" key={k}>
              <dt>{t.status[k]}</dt>
              <dd><FactMark status={k} /><span>{text}</span></dd>
            </div>
          ))}
        </dl>
      </section>
      <section>
        <h2>{t.how.numbers}</h2>
        <ul>
          <li>{t.how.count(RULES.repeatHours)}</li>
          <li>{t.how.walk(RULES.walkMetersPerMinute, RULES.walkDetour)}</li>
          <li>{t.how.longStay(RULES.longStayMinutes / 60)}</li>
          <li>{t.how.location}</li>
        </ul>
      </section>
    </main>
  );
}
