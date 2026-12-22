"use client";
// 現場回報：5 題在同一個畫面，知道的才答，一次送出。位置只要一次。
import { useEffect, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { QUESTIONS, type Question } from "@/spots/config";
import { send } from "./api";
import { countUse } from "./count";
import { askPosition, type Located } from "./position";
import { markSpotsStale } from "./useSpots";

/** 位置放太久就重新問，免得走到下一家還用上一家的位置 */
const FRESH = 60_000;

interface Props {
  locale: Locale;
  spotId: string;
  /** 這個瀏覽器回答過，可以刪除 */
  answered: boolean;
  /** 快速回報頁已經有剛拿到的位置，不必再問一次 */
  position?: Located | null;
  /** has：這個瀏覽器在這裡還有沒有回答 */
  onSaved: (has: boolean) => void;
}

export function Answers({ locale, spotId, answered, position, onSaved }: Props) {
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
    if (!Object.keys(answers).length) return setMessage({ ok: false, text: t.ask.needOne });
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

  return (
    <form className="answers" onSubmit={submit} data-testid="answers">
      <fieldset className="answers__list" disabled={busy}>
        {QUESTIONS.map((q) => (
          <fieldset key={q} className="answers__q">
            <legend>{t.ask.q[q]}</legend>
            <div className="choices">
              {([[true, t.answers[q].yes], [false, t.answers[q].no], [undefined, t.ask.notSure]] as const).map(([v, label]) => (
                <label key={String(v)} className="choice">
                  <input type="radio" name={`q-${q}`} checked={answers[q] === v} data-testid={`${q}-${v === undefined ? "skip" : v ? "yes" : "no"}`}
                    onChange={() => setAnswers((now) => { const next = { ...now }; if (v === undefined) delete next[q]; else next[q] = v; return next; })} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </fieldset>
      <p className="hint">{t.ask.privacy}</p>
      <button className="button button--primary" disabled={busy} data-testid="answers-submit">{busy ? t.ask.sending : t.ask.submit}</button>
      <p ref={status} tabIndex={-1} role="status" className={message && !message.ok ? "notice notice--warn" : "answers__status"} data-testid="answers-status">{message?.text}</p>
      {answered ? (
        <p className="answers__yours">
          <span className="hint">{t.ask.yours}</span>
          <button type="button" className="button button--quiet" disabled={busy} onClick={remove} data-testid="answers-remove">{t.ask.remove}</button>
        </p>
      ) : null}
    </form>
  );
}
