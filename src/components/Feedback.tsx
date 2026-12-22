"use client";
import { useEffect, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { REPO } from "@/lib/site";
import { MAX_FEEDBACK } from "@/spots/limits";
import { send } from "./api";

export function Feedback({ locale }: { locale: Locale }) {
  const t = getCopy(locale).feedback;
  const kinds = Object.keys(t.kinds);
  const [kind, setKind] = useState(kinds[0]!);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (message) status.current?.focus({ preventScroll: true });
  }, [message]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!text.trim()) return setMessage({ ok: false, text: t.empty });
    setBusy(true);
    setMessage(null);
    const r = await send("POST", "/api/feedback", { kind, message: text });
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: r.error === "limited" ? t.limited : t.failed });
    setText("");
    setMessage({ ok: true, text: t.sent });
  };
  return (
    <section aria-labelledby="feedback" id="feedback-form">
      <h2 id="feedback">{t.title}</h2>
      <form className="stack" onSubmit={submit} data-testid="feedback">
        <fieldset disabled={busy}>
          <legend>{t.kind}</legend>
          <div className="choices">
            {kinds.map((k) => (
              <label key={k} className="choice"><input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} /><span>{t.kinds[k]}</span></label>
            ))}
          </div>
        </fieldset>
        <div className="field">
          <label htmlFor="message">{t.message}</label>
          <textarea id="message" rows={5} maxLength={MAX_FEEDBACK} value={text} readOnly={busy} aria-describedby="message-hint" onChange={(e) => setText(e.target.value)} />
          <p className="hint" id="message-hint">{t.hint}</p>
        </div>
        <button className="button button--primary" disabled={busy} data-testid="feedback-submit">{busy ? t.sending : t.submit}</button>
        <p ref={status} tabIndex={-1} role="status" className={message && !message.ok ? "notice notice--warn" : undefined} data-testid="feedback-status">{message?.text}</p>
      </form>
      <p><a href={`${REPO}/issues`} rel="noopener noreferrer" target="_blank">{t.github}</a></p>
    </section>
  );
}
