"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import type { MyIntroduction } from "@/spots/types";
import { send } from "./api";
import { SearchPlaces } from "./SearchPlaces";
import { markSpotsStale } from "./useSpots";

type Mine = { nickname: string; hidden: boolean; list: MyIntroduction[] } | null;

export function Me({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  const [state, setState] = useState<{ status: "loading" | "error" } | { status: "ready"; me: Mine }>({ status: "loading" });
  const [gone, setGone] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keep = useRef<HTMLButtonElement>(null);
  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/me", { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(String(r.status));
      const { me } = (await r.json()) as { me: Mine };
      setState({ status: "ready", me });
    } catch {
      setState((now) => (now.status === "ready" ? now : { status: "error" }));
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 讀取完成後才更新
    void load();
  }, [load]);

  if (state.status !== "ready" || !state.me) {
    return (
      <>
        <h1>{t.me.metaTitle}</h1>
        {state.status === "loading" ? <p role="status">{t.place.loading}</p>
          : state.status === "error" ? <p className="notice notice--warn" role="alert">{t.mine.failed} <button type="button" className="button" onClick={load}>{t.results.retry}</button></p>
          : gone ? <p role="status" data-testid="me-deleted">{t.me.deleted}</p> : <p data-testid="me-none">{t.me.notIn}</p>}
        <p><Link href={`/${locale}`}>{t.mine.find}</Link></p>
      </>
    );
  }
  const { me } = state;
  const run = async (url: string, after?: () => void) => {
    setBusy(true);
    setError(null);
    const r = await send("DELETE", url);
    if (!r.ok && r.error !== "not_found") {
      setBusy(false);
      return setError(r.error === "limited" ? t.write.limited : t.mine.failed);
    }
    after?.();
    markSpotsStale();
    await load();
    setBusy(false);
  };
  const shown = me.list.filter((i) => !i.hidden);
  return (
    <>
      <div className="page-title">
        <h1 data-testid="me-title">{t.me.title(me.nickname)}</h1>
        <p className="lede">{t.me.lede}</p>
      </div>
      {me.hidden ? <p className="notice notice--warn">{t.me.hidden}</p> : null}
      {error ? <p className="notice notice--warn" role="alert">{error}</p> : null}
      {me.list.length ? (
        <>
          <p data-testid="me-stats">{t.me.stats(shown.length, shown.reduce((n, i) => n + i.thanks, 0))}</p>
          <ul className="rows" data-testid="my-introductions">
            {me.list.map((i) => (
              <li key={i.spotId}>
                <div>
                  {i.available ? <Link prefetch={false} href={`/${locale}/place?id=${i.spotId}`}>{i.name}</Link> : <strong>{i.name}</strong>}
                  {i.tip ? <span>{i.tip}</span> : null}
                  <span className="hint">{i.hidden ? t.me.hidden : !i.available ? t.mine.gone : i.thanks ? t.intro.thanks(i.thanks) : ""}</span>
                </div>
                <button type="button" className="button button--quiet" disabled={busy} aria-label={t.me.removeOneOf(i.name)} onClick={() => run(`/api/spots/${i.spotId}/introduction`)}>{t.me.removeOne}</button>
              </li>
            ))}
          </ul>
        </>
      ) : <p>{t.me.none}</p>}
      {me.hidden ? null : (
        <section aria-labelledby="find">
          <h2 id="find">{t.me.find}</h2>
          <SearchPlaces locale={locale} label={t.me.search} item={(s, name) => <Link prefetch={false} href={`/${locale}/place?id=${s.id}#introduce`}>{name}</Link>} />
        </section>
      )}
      <section aria-labelledby="danger">
        <h2 id="danger">{t.me.danger}</h2>
        <p>{t.me.dangerNote}</p>
        {asking ? (
          <p className="rows__actions">
            <button type="button" className="button" ref={keep} autoFocus disabled={busy} onClick={() => setAsking(false)}>{t.me.cancel}</button>
            <button type="button" className="button button--danger" disabled={busy} onClick={() => run("/api/me", () => setGone(true))} data-testid="delete-all">{t.me.dangerConfirm}</button>
          </p>
        ) : <p><button type="button" className="button" onClick={() => setAsking(true)} data-testid="delete-ask">{t.me.danger}</button></p>}
      </section>
    </>
  );
}
