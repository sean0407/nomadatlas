import type { Question } from "@/spots/config";
import { RULES } from "@/spots/config";
import type { Fact } from "@/spots/trust";
import type { Locale } from "@/i18n/locales";
import { getCopy, type Copy } from "@/i18n";
import { absoluteDate } from "@/lib/format";

/** 狀態符號：實心＝現場確認、空心＝有人提到、虛線＝還沒有人確認、一半＝說法不一。一定和文字一起出現。 */
export function FactMark({ status }: { status: Fact["status"] | "none" }) {
  return <span className={`fact-mark fact-mark--${status}`} aria-hidden="true" />;
}

export function factDetail(t: Copy, f: Fact, locale: Locale): string {
  const d = absoluteDate(f.last, locale);
  const n = f.yes + f.no;
  if (f.status === "conflict") return t.detail.conflict(f.yes, f.no, d) + (f.old ? (locale === "en" ? ". " : "。") + t.detail.conflictOld(RULES.staleDays) : "");
  if (f.status === "stale") return f.onSite ? t.detail.staleConfirmed(n, d, RULES.staleDays) : t.detail.staleMentioned(n, d, RULES.staleDays);
  return f.status === "confirmed" ? t.detail.confirmed(n, d) : t.detail.mentioned(n, d);
}

/** 一項條件：主題、答案、狀態；detail 時再列人數與日期 */
export function FactRow({ locale, question, fact, detail = false }: { locale: Locale; question: Question; fact: Fact | undefined; detail?: boolean }) {
  const t = getCopy(locale);
  const status = fact?.status ?? "none";
  return (
    <div className="sfact" data-testid={`fact-${question}`} data-status={status} data-answer={fact ? String(fact.answer) : undefined}>
      <dt>{t.topic[question]}</dt>
      <dd>
        <FactMark status={status} />
        <span className="sfact__text">
          {fact && fact.answer !== null ? <strong>{fact.answer ? t.answers[question].yes : t.answers[question].no}</strong> : null}
          <span className="sfact__status">{t.status[status]}</span>
          {detail && fact ? <span className="sfact__detail">{factDetail(t, fact, locale)}</span> : null}
        </span>
      </dd>
    </div>
  );
}
