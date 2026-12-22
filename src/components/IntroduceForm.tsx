"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Locale } from "@/i18n/locales";
import { getCopy } from "@/i18n";
import { QUESTIONS, type Question } from "@/spots/config";
import type { DaySpec, Hours } from "@/spots/hours";
import { MAX_TIP } from "@/spots/limits";
import { send } from "./api";
import { askPosition } from "./position";
import { markSpotsStale } from "./useSpots";

type DayKind = "unknown" | "open" | "closed";
interface Day {
  kind: DayKind;
  open: string;
  close: string;
}
const toDay = (d: DaySpec | undefined): Day => (d === "closed" ? { kind: "closed", open: "", close: "" } : d ? { kind: "open", ...d } : { kind: "unknown", open: "", close: "" });
const fromDay = (d: Day): DaySpec => (d.kind === "unknown" ? null : d.kind === "closed" ? "closed" : { open: d.open, close: d.close });

export function IntroduceForm({ locale, spotId, name, nickname, mine, onSaved }: { onSaved: () => void; locale: Locale; spotId: string; name: string; nickname: string; mine: { tip: string | null; hours: Hours | null } | null }) {
  const t = getCopy(locale);
  const w = t.write;
  const [open, setOpen] = useState(false);
  // 每次都重新回答，不預填舊答案：發布的就是「現在」知道的事
  const [answers, setAnswers] = useState<Partial<Record<Question, boolean>>>({});
  const [tip, setTip] = useState(mine?.tip ?? "");
  const [weekday, setWeekday] = useState(() => toDay(mine?.hours?.weekday));
  const [weekend, setWeekend] = useState(() => toDay(mine?.hours?.weekend));
  // 沒有動到、也沒有勾「沒變」時不送營業時間，舊的才不會變成今天確認過
  const [hoursNow, setHoursNow] = useState(!mine?.hours);
  const [hoursSame, setHoursSame] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  // 送出時欄位會鎖住、焦點跟著不見；沒成功時把焦點帶到說明，鍵盤與螢幕閱讀器才接得下去
  useEffect(() => {
    if (message && !message.ok) status.current?.focus();
  }, [message]);
  const errors: Record<string, string> = { need_one: w.needOne, bad_tip: w.badTip, bad_hours: w.badHours, limited: w.limited };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!Object.keys(answers).length) return setMessage({ ok: false, text: w.needOne });
    setBusy(true);
    setMessage(null);
    const p = await askPosition({ timeout: 8_000 });
    const r = await send<{ onSite: boolean }>("POST", `/api/spots/${spotId}/introduction`, {
      answers, tip: tip.trim(), position: p.ok ? p.position : null,
      ...(hoursNow || hoursSame ? { hours: { weekday: fromDay(weekday), weekend: fromDay(weekend) } } : {}),
    });
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: errors[r.error] ?? w.failed });
    markSpotsStale();
    onSaved();
    setOpen(false);
    setAnswers({});
    setHoursNow(false);
    setHoursSame(false);
    setMessage({ ok: true, text: r.data.onSite ? w.publishedOnSite : w.publishedOffSite });
  };

  return (
    <div className="introduce" id="introduce">
      <p ref={status} tabIndex={-1} role="status" className={message && !message.ok ? "notice notice--warn" : undefined} data-testid="introduce-status">{busy ? w.submitting : message?.text}</p>
      {open ? (
        <form className="stack" onSubmit={submit} data-testid="introduce-form">
          <h3>{w.title(name)}</h3>
          <p className="hint">{w.as(nickname)}</p>
          {/* 送出途中不能再改，免得以為後來改的也發布了 */}
          <fieldset className="stack" disabled={busy}>
          <h4>{w.facts}</h4>
          {QUESTIONS.map((q) => (
            <fieldset key={q}>
              <legend>{t.topic[q]}</legend>
              <div className="choices">
                {([[true, t.answers[q].yes], [false, t.answers[q].no], [undefined, w.notSure]] as const).map(([v, label]) => (
                  <label key={String(v)} className="choice">
                    <input type="radio" name={`a-${q}`} checked={answers[q] === v} data-testid={`introduce-${q}-${v === undefined ? "skip" : v ? "yes" : "no"}`}
                      onChange={() => setAnswers((now) => { const next = { ...now }; if (v === undefined) delete next[q]; else next[q] = v; return next; })} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="field">
            <label htmlFor="tip">{w.tip}</label>
            <textarea id="tip" rows={5} maxLength={MAX_TIP} value={tip} aria-describedby="tip-hint" onChange={(e) => setTip(e.target.value)} />
            <p className="hint" id="tip-hint">{w.tipHint}</p>
          </div>
          <h4>{w.hours}</h4>
          <p className="hint">{w.hoursHint}</p>
          <DayInput t={t} id="weekday" label={t.place.weekday} day={weekday} set={(d) => { setWeekday(d); setHoursNow(true); }} />
          <DayInput t={t} id="weekend" label={t.place.weekend} day={weekend} set={(d) => { setWeekend(d); setHoursNow(true); }} />
          {hoursNow || (weekday.kind === "unknown" && weekend.kind === "unknown") ? null : (
            <label className="check">
              <input type="checkbox" checked={hoursSame} onChange={(e) => setHoursSame(e.target.checked)} data-testid="hours-same" /> {w.hoursSame}
            </label>
          )}
          <p className="hint">{t.ask.privacy}</p>
          </fieldset>
          <button className="button button--primary" disabled={busy} data-testid="introduce-submit">{busy ? w.submitting : w.submit}</button>
        </form>
      ) : (
        <p className="introduce__open">
          <button type="button" className="button button--primary" onClick={() => { setMessage(null); setOpen(true); }} data-testid="introduce-open">{mine ? w.edit : w.open}</button>
          <Link href={`/${locale}/me`}>{t.nav.me}</Link>
        </p>
      )}
    </div>
  );
}

function DayInput({ t, id, label, day, set }: { t: ReturnType<typeof getCopy>; id: string; label: string; day: Day; set: (d: Day) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="choices">
        {(["unknown", "open", "closed"] as const).map((k) => (
          <label key={k} className="choice">
            <input type="radio" name={`h-${id}`} checked={day.kind === k} onChange={() => set({ ...day, kind: k })} data-testid={`${id}-${k}`} />
            <span>{t.write.hoursState[k]}</span>
          </label>
        ))}
      </div>
      {day.kind === "open" ? (
        <div className="times">
          <label>{t.write.from} <input type="time" className="input" required value={day.open} onChange={(e) => set({ ...day, open: e.target.value })} data-testid={`${id}-from`} /></label>
          <label>{t.write.to} <input type="time" className="input" required value={day.close} onChange={(e) => set({ ...day, close: e.target.value })} data-testid={`${id}-to`} /></label>
        </div>
      ) : null}
    </fieldset>
  );
}
