"use client";
import Link from "next/link";
import { useState } from "react";
import { MAX_LIST, MAX_TITLE } from "@/spots/limits";
import type { Locale } from "@/i18n/locales";
import { getCopy } from "@/i18n";
import { districtName } from "@/spots/config";
import { send } from "./api";
import { countUse } from "./count";
import { Icon } from "./Icon";
import { links, places, useNotStored, type SavedLink } from "./saved";
import { spotName } from "./Paid";
import { useSpots } from "./useSpots";

export function Mine({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  const mine = places.use();
  const shared = links.use();
  const unsaved = useNotStored();
  const spots = useSpots();
  const byId = new Map(spots.data?.spots.map((s) => [s.id, s]));
  return (
    <>
      <div className="page-title">
        <h1>{t.mine.title}</h1>
        <p className="lede">{t.mine.lede}</p>
      </div>
      {unsaved ? <p className="notice notice--warn" role="status" data-testid="not-stored">{t.mine.notStored}</p> : null}
      {mine.length ? (
        <ul className="rows" data-testid="my-places">
          {mine.map((p) => {
            const s = byId.get(p.id);
            const gone = spots.status === "ready" && !s;
            return (
              <li key={p.id}>
                <div>
                  {gone ? <strong>{p.name}</strong> : <Link prefetch={false} href={`/${locale}/place?id=${p.id}`}>{s ? spotName(s, locale) : p.name}</Link>}
                  <span className="hint">{gone ? t.mine.gone : s ? `${t.category[s.category]}${locale === "en" ? ", " : "，"}${districtName(s.district, locale !== "en")}` : ""}</span>
                </div>
                <button type="button" className="button button--quiet" aria-label={t.mine.removeOf(p.name)} onClick={() => places.update((now) => now.filter((x) => x.id !== p.id))}>{t.mine.remove}</button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty" data-testid="mine-empty">
          <Icon name="save" size={40} />
          <p>{t.mine.empty}</p>
          <Link className="button button--primary" href={`/${locale}`}>{t.mine.find}</Link>
        </div>
      )}
      {mine.length ? <p><Link href={`/${locale}`}>{t.mine.find}</Link></p> : null}
      {mine.length ? <Share locale={locale} ids={mine.filter((p) => spots.status !== "ready" || byId.has(p.id)).map((p) => p.id)} /> : null}
      <Links locale={locale} shared={shared} />
    </>
  );
}

function Share({ locale, ids }: { locale: Locale; ids: string[] }) {
  const t = getCopy(locale);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (ids.length > MAX_LIST) return setError(t.mine.tooMany(MAX_LIST));
    setBusy(true);
    setError(null);
    const name = title.trim() || t.mine.listNamePlaceholder;
    const r = await send<{ slug: string; count: number }>("POST", "/api/lists", { title: name, spotIds: ids });
    setBusy(false);
    if (!r.ok) return setError(r.error === "bad_title" ? t.mine.badTitle : r.error === "limited" ? t.mine.limited : t.mine.failed);
    countUse("share");
    links.update((now) => [{ slug: r.data.slug, title: name, count: r.data.count }, ...now]);
    setTitle("");
  };
  return (
    <section aria-labelledby="share">
      <h2 id="share">{t.mine.share}</h2>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="list-title">{t.mine.listName}</label>
          <input id="list-title" value={title} maxLength={MAX_TITLE} placeholder={t.mine.listNamePlaceholder} aria-describedby="list-hint" autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
          <p className="hint" id="list-hint">{t.mine.listNameHint}</p>
        </div>
        <button className="button button--primary" disabled={busy || !ids.length} data-testid="create-link">{busy ? t.mine.creating : t.mine.create}</button>
        {error ? <p className="notice notice--warn" role="alert">{error}</p> : null}
      </form>
    </section>
  );
}

function Links({ locale, shared }: { locale: Locale; shared: SavedLink[] }) {
  const t = getCopy(locale);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const remove = async (l: SavedLink) => {
    const r = await send("DELETE", `/api/lists/${l.slug}`);
    // 伺服器上已經沒有的連結，直接從清單拿掉
    if (r.ok || r.error === "not_found") {
      links.update((now) => now.filter((x) => x.slug !== l.slug));
      return setMessage({ ok: true, text: t.mine.deleted });
    }
    setMessage({ ok: false, text: r.error === "not_owner" ? t.mine.notOwner : r.error === "limited" ? t.mine.limited : t.mine.failed });
  };
  const copy = async (l: SavedLink, input: HTMLInputElement | null) => {
    input?.select();
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/${locale}/list#${l.slug}`);
      setCopied(l.slug);
    } catch {
      setCopied(null); // 瀏覽器不給複製時，網址已經選取，可以自己複製
    }
  };
  // 刪掉最後一個連結後，「已刪除」的訊息還要看得到
  if (!shared.length && !message) return null;
  return (
    <section aria-labelledby="links">
      <h2 id="links">{t.mine.links}</h2>
      <p className="hint">{t.mine.linksHint}</p>
      <p role="status" className={message && !message.ok ? "notice notice--warn" : undefined}>{message?.text}</p>
      <ul className="rows" data-testid="my-links">
        {shared.map((l) => (
          <li key={l.slug} className="rows__link">
            <Link href={`/${locale}/list#${l.slug}`}>{l.title}</Link>
            <input readOnly className="input" id={`link-${l.slug}`} aria-label={l.title} value={typeof window === "undefined" ? "" : `${window.location.origin}/${locale}/list#${l.slug}`} onFocus={(e) => e.target.select()} data-testid="share-url" />
            <span className="rows__actions">
              <button type="button" className="button" onClick={() => copy(l, document.getElementById(`link-${l.slug}`) as HTMLInputElement | null)}>{copied === l.slug ? t.mine.copied : t.mine.copy}</button>
              <button type="button" className="button button--quiet" aria-label={t.mine.deleteOf(l.title)} onClick={() => remove(l)} data-testid="delete-link">{t.mine.delete}</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
