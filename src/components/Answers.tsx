"use client";
// 適不適合工作：每一列是一項條件目前的狀態，在現場的人直接點「有」或「沒有」更新。知道的才答，一次送出，位置只要一次。
import { useEffect, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { QUESTIONS, type Question } from "@/spots/config";
import type { Facts } from "@/spots/trust";
import { send } from "./api";
import { countUse } from "./count";
import { factDetail } from "./Fact";
import { Icon } from "./Icon";
import { askPosition, type Located } from "./position";
import { markSpotsStale } from "./useSpots";
import { YesNo, withAnswer } from "./YesNo";

/** 位置放太久就重新問，免得走到下一家還用上一家的位置 */
const FRESH = 60_000;

interface Props {
  locale: Locale;
  spotId: string;
  /** 這個瀏覽器回答過，可以刪除 */
  answered: boolean;
  /** 目前的狀態；快速回報頁不顯示 */
  facts?: Facts;
  /** 快速回報頁已經有剛拿到的位置，不必再問一次 */
  position?: Located | null;
  /** has：這個瀏覽器在這裡還有沒有回答 */
  onSaved: (has: boolean) => void;
}

export function Answers({ locale, spotId, answered, facts, position, onSaved }: Props) {
  const t = getCopy(locale);
  const [answers, setAnswers] = useState<Partial<Record<Question, boolean>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // 送出時欄位會鎖住、焦點跟著不見；有結果時把焦點帶到說明，鍵盤與螢幕閱讀器才接得下去
  useEffect(() => {
    if (message) status.current?.focus({ preventScroll: true });
  }, [message]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    let at = position && Date.now() - position.at < FRESH ? position.value : null;
    if (!at) {
      const p = await askPosition({ timeout: 8_000 });
      if (p.ok) at = p.position;
    }
    const r = await send<{ onSite: boolean }>("POST", `/api/spots/${spotId}/reports`, { answers, position: at });
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: r.error === "limited" ? t.ask.limited : t.ask.failed });
    setMessage({ ok: true, text: r.data.onSite ? t.ask.savedOnSite : t.ask.savedOffSite });
    setAnswers({});
    markSpotsStale();
    countUse("report");
    onSaved(true);
  };
  const remove = async () => {
    setBusy(true);
    setMessage(null);
    const r = await send("DELETE", `/api/spots/${spotId}/reports`);
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: t.mine.failed });
    setMessage({ ok: true, text: t.ask.removed });
    markSpotsStale();
    onSaved(false);
  };

  const count = Object.keys(answers).length;
  return (
    <form className="answers" onSubmit={submit} data-testid="answers">
      <fieldset className="answers__list" disabled={busy}>
        {QUESTIONS.map((q) => {
          const f = facts?.[q];
          const status = f?.status ?? "none";
          return (
            <fieldset key={q} className="qrow" {...(facts ? { "data-testid": `fact-${q}`, "data-status": status, "data-answer": f ? String(f.answer) : undefined } : {})}>
              <legend className="visually-hidden">{t.ask.q[q]}</legend>
              <span className="qrow__icon"><Icon name={q} /></span>
              <span className="qrow__text">
                <strong>{t.topic[q]}</strong>
                {facts ? <span>{f ? `${f.answer === null ? "" : `${f.answer ? t.answers[q].yes : t.answers[q].no}${locale === "en" ? ". " : "："}`}${factDetail(t, f, locale)}` : t.status.none}</span> : null}
              </span>
              <YesNo t={t} question={q} id="" value={answers[q]} onChange={(v) => setAnswers((now) => withAnswer(now, q, v))} />
            </fieldset>
          );
        })}
      </fieldset>
      {count ? (
        <div className="answers__send">
          <button className="button button--primary button--big" disabled={busy} aria-busy={busy} data-testid="answers-submit">{busy ? t.ask.sending : t.ask.submit(count)}</button>
          <p className="hint">{t.ask.privacy}</p>
        </div>
      ) : null}
      <p ref={status} tabIndex={-1} role="status" className={!message ? "answers__status" : message.ok ? "notice notice--ok" : "notice notice--warn"} data-testid="answers-status">{message?.text}</p>
      {answered ? <button type="button" className="link-button" disabled={busy} onClick={remove} data-testid="answers-remove">{t.ask.remove}</button> : null}
    </form>
  );
}
