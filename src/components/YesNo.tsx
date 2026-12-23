"use client";
import type { Copy } from "@/i18n";
import type { Question } from "@/spots/config";

/** 一題的兩個選項：再點一次就取消，所以不需要「不確定」 */
export function YesNo({ t, question: q, value, onChange, id }: { t: Copy; question: Question; value: boolean | undefined; onChange: (v: boolean | undefined) => void; id: string }) {
  return (
    <span className="yesno">
      {([true, false] as const).map((v) => (
        <label key={String(v)}>
          <input type="checkbox" checked={value === v} aria-label={`${v ? t.ask.short[q].yes : t.ask.short[q].no}: ${v ? t.answers[q].yes : t.answers[q].no}`} onChange={(e) => onChange(e.target.checked ? v : undefined)} data-testid={`${id}${q}-${v ? "yes" : "no"}`} />
          <span>{v ? t.ask.short[q].yes : t.ask.short[q].no}</span>
        </label>
      ))}
    </span>
  );
}

/** 改一題的答案；undefined 是取消 */
export function withAnswer(now: Partial<Record<Question, boolean>>, q: Question, v: boolean | undefined) {
  const next = { ...now };
  if (v === undefined) delete next[q];
  else next[q] = v;
  return next;
}
