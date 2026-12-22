"use client";
import { useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { ISSUES, type Issue } from "@/spots/config";
import { send } from "./api";
import { askPosition } from "./position";
import { markSpotsStale } from "./useSpots";

export function Issues({ locale, spotId, onSaved }: { locale: Locale; spotId: string; onSaved: () => void }) {
  const t = getCopy(locale).issue;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const report = async (kind: Issue) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const p = await askPosition({ timeout: 8_000 });
    const r = await send<{ onSite: boolean }>("POST", `/api/spots/${spotId}/issues`, { kind, position: p.ok ? p.position : null });
    setBusy(false);
    if (!r.ok) return setMessage({ ok: false, text: r.error === "limited" ? t.limited : t.failed });
    setMessage({ ok: true, text: r.data.onSite ? t.onSite : t.offSite });
    markSpotsStale();
    onSaved();
  };
  return (
    <details className="issues" data-testid="issues">
      <summary>{t.title}</summary>
      <div className="choices">
        {ISSUES.map((k) => <button key={k} type="button" className="choice-button" disabled={busy} onClick={() => report(k)} data-testid={`issue-${k}`}>{t.kinds[k]}</button>)}
      </div>
      <p role="status" className={message && !message.ok ? "notice notice--warn" : undefined} data-testid="issue-status">{message?.text}</p>
    </details>
  );
}
