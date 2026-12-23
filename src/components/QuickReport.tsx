"use client";
// 快速回報：找出我在哪一家 → 5 題一次答完。給在現場的人用，步驟越少越好。
import { useEffect, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { RULES } from "@/spots/config";
import { metersBetween } from "@/spots/decide";
import type { SpotLite } from "@/spots/types";
import { Answers } from "./Answers";
import { Icon } from "./Icon";
import { spotName } from "./Paid";
import { askPosition, type Located } from "./position";
import { SearchPlaces } from "./SearchPlaces";
import { loadedSpots } from "./useSpots";

/** 定位會飄，列出的範圍比「算在現場」的距離再寬一點 */
const NEARBY = RULES.onSiteMeters * 2;

export function QuickReport({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [near, setNear] = useState<{ spot: SpotLite; meters: number }[] | null>(null);
  const [position, setPosition] = useState<Located | null>(null);
  const [picked, setPicked] = useState<{ spot: SpotLite; position: Located | null } | null>(null);
  const [saved, setSaved] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (picked) heading.current?.focus();
  }, [picked]);

  const locate = async () => {
    setLocating(true);
    setProblem(null);
    const [r, data] = await Promise.all([askPosition({ maximumAge: 10_000 }), loadedSpots()]);
    setLocating(false);
    if (!r.ok) return setProblem(r.reason === "denied" ? t.report.denied : t.report.failed);
    if (!data) return setProblem(t.results.error);
    setPosition({ at: Date.now(), value: r.position });
    setNear(data.spots.filter((s) => s.category !== "room").map((spot) => ({ spot, meters: Math.round(metersBetween(r.position, spot)) })).filter((x) => x.meters <= NEARBY).sort((a, b) => a.meters - b.meters).slice(0, 8));
  };
  const pick = (spot: SpotLite) => setPicked({ spot, position });

  if (picked) {
    return (
      <>
        <h1 ref={heading} tabIndex={-1} data-testid="report-place">{spotName(picked.spot, locale)}</h1>
        <Answers key={picked.spot.id} locale={locale} spotId={picked.spot.id} answered={saved} position={picked.position} onSaved={setSaved} />
        <p><button type="button" className={saved ? "button button--primary" : "button button--quiet"} onClick={() => { setPicked(null); setNear(null); setSaved(false); }} data-testid="report-next">{t.report.next}</button></p>
      </>
    );
  }
  return (
    <>
      <div className="page-title">
        <h1>{t.report.title}</h1>
        <p className="lede">{t.report.lede}</p>
      </div>
      <div className="stack">
        <button type="button" className="button button--primary button--big" disabled={locating} onClick={locate} aria-busy={locating} data-testid="report-locate"><Icon name="locate" />{locating ? t.form.locating : t.report.locate}</button>
        <p className="hint">{t.report.saveHint}</p>
        <p role="status" className={problem ? "notice notice--warn" : "visually-hidden"} data-testid="report-problem">{problem}</p>
      </div>
      {near ? (
        <section aria-labelledby="pick">
          <h2 id="pick">{t.report.pick}</h2>
          {near.length ? (
            <ul className="near" data-testid="near">
              {near.map((x) => (
                <li key={x.spot.id}><button type="button" className="near__item" onClick={() => pick(x.spot)}><strong>{spotName(x.spot, locale)}</strong><span className="hint">{t.report.meters(x.meters)}</span></button></li>
              ))}
            </ul>
          ) : <p>{t.report.none(NEARBY)}</p>}
        </section>
      ) : null}
      <SearchPlaces locale={locale} label={t.report.search} item={(s, name) => <button type="button" className="link-button" onClick={() => pick(s)}>{name}</button>} />
    </>
  );
}
