import { QUESTIONS, RULES, type Question } from "@/spots/config";
import type { Fact, Facts } from "@/spots/trust";
import type { Locale } from "@/i18n/locales";
import { getCopy, type Copy } from "@/i18n";
import { absoluteDate } from "@/lib/format";
import { Icon } from "./Icon";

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

const state = (f: Fact | undefined) => ({ status: f?.status ?? ("none" as const), answer: f ? String(f.answer) : undefined });

/** 收起的選擇：只有圖示，顏色表示可信度。完全沒有資料時不畫 */
export function FactIcons({ locale, facts }: { locale: Locale; facts: Facts }) {
  const t = getCopy(locale);
  const known = QUESTIONS.filter((q) => facts[q]);
  if (!known.length) return null;
  return (
    <ul className="fact-icons">
      {known.map((q) => {
        const { status, answer } = state(facts[q]);
        return <li key={q} data-status={status} data-answer={answer}><Icon name={q} size={18} /><span className="visually-hidden">{factLabel(t, q, facts[q])}</span></li>;
      })}
    </ul>
  );
}

/** 條件一覽：五格圖示。你要的條件排前面 */
export function FactGrid({ locale, facts, want }: { locale: Locale; facts: Facts; want: readonly Question[] }) {
  const t = getCopy(locale);
  return (
    <ul className="fact-grid">
      {[...QUESTIONS].sort((a, b) => Number(want.includes(b)) - Number(want.includes(a))).map((q) => {
        const { status, answer } = state(facts[q]);
        return (
          <li key={q} data-testid={`fact-${q}`} data-status={status} data-answer={answer} data-want={want.includes(q)}>
            <span className="fact-grid__icon"><Icon name={q} /></span>
            <strong>{answer === "true" ? t.answers[q].yes : answer === "false" ? t.answers[q].no : t.topic[q]}</strong>
            <span>{t.statusShort[status]}</span>
          </li>
        );
      })}
    </ul>
  );
}

const factLabel = (t: Copy, q: Question, f: Fact | undefined) => `${t.topic[q]}: ${f && f.answer !== null ? `${f.answer ? t.answers[q].yes : t.answers[q].no}, ` : ""}${t.status[f?.status ?? "none"]}`;
