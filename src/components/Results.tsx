"use client";
// 3 個選擇：清單一次展開一個，和地圖連動。
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { getCopy, type Copy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { QUESTIONS, RULES, districtName, type Mode, type Question, type Stay } from "@/spots/config";
import { contrasts } from "@/spots/contrast";
import type { Decision } from "@/spots/decide";
import type { Near } from "@/spots/origin";
import { effectiveNeeds, type Origin } from "@/spots/rank";
import { confirmedNeeds, hasConfirmed } from "@/spots/reason";
import type { SpotsData } from "@/spots/types";
import { NeedToggles, type Change } from "./Ask";
import { Icon } from "./Icon";
import { OptionCard, optionKey, optionPoints } from "./OptionCard";
import { StreetMap } from "./StreetMap";
import { reloadSpots } from "./useSpots";

const pos = ({ lat, lon }: Origin): Origin => ({ lat, lon });

/** 載入中的樣子：和真的結果一樣高，載入完成時畫面不會跳 */
export function ResultsSkeleton({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  return (
    <div className="results" data-testid="results-loading">
      <div className="results__ask">
        <h1 className="skeleton-title">{t.results.loading}</h1>
        <div className="skeleton skeleton--modes" /><div className="skeleton skeleton--rail" /><div className="skeleton skeleton--needs" />
      </div>
      <div className="results__map"><div className="skeleton skeleton--map" /></div>
      <div className="results__list"><div className="skeleton skeleton--open" /><div className="skeleton skeleton--row" /><div className="skeleton skeleton--row" /></div>
    </div>
  );
}

export function Results({ t, locale, headingRef, controls, decision, near, mode, at, needs, rawNeeds, onNeeds, stay, now, data, live, status, batch, onBatch, onChange }: {
  t: Copy; locale: Locale; headingRef: React.RefObject<HTMLHeadingElement | null>; controls: React.ReactNode;
  decision: Decision | null; near: Near | null; mode: Mode; at: string | null; needs: Question[]; rawNeeds: Question[]; onNeeds: Change; stay: Stay; now: number; data: SpotsData | null; live: boolean;
  status: "loading" | "error" | "ready"; batch: number; onBatch: (n: number) => void; onChange: () => void;
}) {
  const want = mode === "meet" ? [] : effectiveNeeds(needs, stay);
  const options = decision?.options ?? null;
  const shown = useMemo(() => options?.slice(batch * RULES.picks, (batch + 1) * RULES.picks) ?? [], [options, batch]);
  const inDistrict = near?.kind === "district";
  const heading = !near ? t.title
    : near.kind === "me" ? t.results.heading.me
    : near.kind === "station" ? t.results.heading.station(locale === "en" ? near.station.en : near.station.zh)
    : t.results.heading.district(districtName(near.district, locale !== "en"));
  const places = shown.map((o) => o.pick.spot);
  const nothing = mode === "work" && live && shown.length > 0 && (want.length ? places.every((s) => confirmedNeeds(s, want) === 0) : !places.some(hasConfirmed));
  const mismatch = places.some((s) => (want.length ? want : QUESTIONS).some((q) => s.facts[q]));
  const points = shown.flatMap((o, i) => optionPoints(o, batch * RULES.picks + i + 1));
  const special = useMemo(() => (data ? contrasts(shown.filter((o) => o.kind === "work").map((o) => o.pick), data.spots, Math.min(...(options ?? []).map((o) => o.pick.meters)), now ? new Date(now) : null) : new Map()), [shown, options, data, now]);

  // 一次展開一個；null 是全部收起。展開的那個不在這一批裡時，回到第一個
  const [chosen, setChosen] = useState<string | null | undefined>(undefined);
  const [hover, setHover] = useState<string | null>(null);
  const keys = shown.map(optionKey);
  const open = chosen === undefined || (chosen !== null && !keys.includes(chosen)) ? keys[0] ?? null : chosen;
  const active = shown.find((o) => optionKey(o) === (hover ?? open));
  const activeIds = active ? optionPoints(active, 0).map((p) => p.id) : [];
  const openFromMap = (id: string) => {
    // 同一個會議室可能屬於好幾個選擇；再按一次標記就換下一個
    const same = shown.filter((x) => optionPoints(x, 0).some((p) => p.id === id)).map(optionKey);
    if (!same.length) return;
    const next = same[(same.indexOf(open ?? "") + 1) % same.length]!;
    setHover(null);
    setChosen(next);
    reveal.current = next;
  };
  // 上一張卡片收起後位置才確定，所以等畫面更新完再捲過去
  const reveal = useRef<string | null>(null);
  useEffect(() => {
    const key = reveal.current;
    reveal.current = null;
    const button = key && document.getElementById(`pick-${key}`);
    if (!button) return;
    button.focus({ preventScroll: true });
    button.closest("li")?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [open]);

  return (
    <div className="results" data-testid="results">
      <div className="results__ask">
        <div className="results__head">
          <h1 ref={headingRef} tabIndex={-1}>{heading}</h1>
          <button type="button" className="button button--quiet" onClick={onChange} data-testid="change-location"><Icon name="swap" size={18} />{t.results.change}</button>
        </div>
        {controls}
        {mode === "meet" ? null : <NeedToggles t={t} mode={mode} needs={rawNeeds} onChange={onNeeds} />}
      </div>
      {near && data && shown.length ? (
        <div className="results__map">
          <StreetMap locale={locale} start={inDistrict ? null : near.origin} center={near.origin} points={points} landmarks={data.landmarks} active={activeIds} onPick={openFromMap}
            lines={shown.flatMap((o) => (o.kind === "split" ? [[pos(o.pick.spot), pos(o.room.spot)] as [Origin, Origin]] : []))} />
        </div>
      ) : null}
      <div className="results__list">
        {status === "error" ? <p className="notice notice--warn" role="alert">{t.results.error} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button></p> : null}
        {status === "ready" && !live ? <p className="notice notice--warn" role="status" data-testid="live-down">{t.results.liveDown} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button></p> : null}
        {options && !shown.length ? <p className="notice">{options.length ? t.results.end : t.results.empty}</p> : null}
        {live && decision && !decision.hasCalls && decision.hasRooms && batch === 0 ? <p className="notice" data-testid="no-calls">{t.results.noCalls}</p> : null}
        {decision && !decision.hasRooms && batch === 0 ? <p className="notice" data-testid="no-rooms">{decision.roomsClosed ? t.results.roomsClosed : t.results.noRooms}</p> : null}
        {nothing ? <p className="notice" data-testid="none-confirmed">{mismatch ? t.results.noneMatch : want.length ? t.results.noneWanted : t.results.noneConfirmed} <Link prefetch={false} href={`/${locale}/report`}>{t.results.beFirst}</Link></p> : null}
        {data && shown.length ? (
          <ol className="picks" data-testid="picks" start={batch * RULES.picks + 1}>
            {shown.map((o, i) => (
              <OptionCard key={optionKey(o)} t={t} locale={locale} option={o} n={batch * RULES.picks + i + 1} want={want} from={near?.kind ?? "me"} operators={data.operators} at={at} now={now}
                special={special.get(o.pick.spot.id)} open={open === optionKey(o)} onToggle={() => { setHover(null); setChosen(open === optionKey(o) ? null : optionKey(o)); if (open !== optionKey(o)) reveal.current = optionKey(o); }} onHover={(on) => setHover(on ? optionKey(o) : null)} />
            ))}
          </ol>
        ) : null}
        {options ? (
          <div className="results__more">
            {options.length > (batch + 1) * RULES.picks ? <button type="button" className="button" onClick={() => onBatch(batch + 1)} data-testid="more">{t.results.more}</button> : null}
            {batch > 0 ? <button type="button" className="button button--quiet" onClick={() => onBatch(0)}>{t.results.restart}</button> : null}
            <Link prefetch={false} href={`/${locale}/how`}>{t.results.how}</Link>
          </div>
        ) : null}
      </div>
    </div>
  );
}
