"use client";
// 分享的清單。代號放在網址 # 後面，網頁伺服器的記錄裡不會出現，也不會被搜尋引擎收錄。
import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { districtName, type Category, type DistrictId } from "@/spots/config";
import { spotName } from "./Paid";
import { useSpots } from "./useSpots";

interface List {
  title: string;
  spots: { id: string; name: string; category: Category; district: DistrictId }[];
}
const subscribe = (l: () => void) => {
  window.addEventListener("hashchange", l);
  return () => window.removeEventListener("hashchange", l);
};

export function SharedList({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  const slug = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  if (slug === null) return <h1>{t.list.title}</h1>;
  return /^[\w-]{43}$/.test(slug) ? <Loaded key={slug} locale={locale} slug={slug} /> : <NotFound locale={locale} />;
}

function NotFound({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  return (
    <>
      <h1 data-testid="list-missing">{t.list.notFound}</h1>
      <p><Link href={`/${locale}`}>{t.list.cta}</Link></p>
    </>
  );
}

function Loaded({ locale, slug }: { locale: Locale; slug: string }) {
  const t = getCopy(locale);
  const spots = useSpots();
  const [state, setState] = useState<"loading" | "missing" | "error" | List>("loading");
  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/lists/${slug}`, { signal: AbortSignal.timeout(15_000) });
      const next = r.status === 404 ? "missing" : r.ok ? ((await r.json()) as List) : "error";
      setState(next);
    } catch {
      setState("error");
    }
  }, [slug]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 讀取完成後才更新
    void load();
  }, [load]);
  if (state === "missing") return <NotFound locale={locale} />;
  if (state === "loading" || state === "error") {
    return (
      <>
        <h1>{t.list.title}</h1>
        {state === "loading" ? <p role="status">{t.list.loading}</p> : <p className="notice notice--warn" role="alert">{t.list.failed} <button type="button" className="button" onClick={load}>{t.results.retry}</button></p>}
      </>
    );
  }
  const byId = new Map(spots.data?.spots.map((s) => [s.id, s]));
  return (
    <>
      <div className="page-title">
        <h1 data-testid="list-title">{state.title}</h1>
        <p className="lede">{state.spots.length ? t.list.lede(state.spots.length) : t.list.empty}</p>
      </div>
      <ul className="rows" data-testid="list-places">
        {state.spots.map((s) => {
          const known = byId.get(s.id);
          return (
            <li key={s.id}>
              <div>
                <Link prefetch={false} href={`/${locale}/place?id=${s.id}`}>{known ? spotName(known, locale) : s.name}</Link>
                <span className="hint">{t.category[s.category]}{locale === "en" ? ", " : "，"}{districtName(s.district, locale !== "en")}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <p><Link className="button button--primary" href={`/${locale}`}>{t.list.cta}</Link></p>
    </>
  );
}
