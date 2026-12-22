"use client";
// 地點頁：店名、地址與位置來自靜態檔，大家的回報來自 API。回報讀不到時，其他內容照樣看得到。
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { BRAND } from "@/lib/site";
import { QUESTIONS, RULES, districtName, isSpotId } from "@/spots/config";
import { rankRooms } from "@/spots/decide";
import { openState } from "@/spots/hours";
import type { PlaceChunk } from "@/spots/payload";
import type { SpotLite, SpotLive, SpotsData } from "@/spots/types";
import { Answers } from "./Answers";
import { countUse } from "./count";
import { FactRow } from "./Fact";
import { HoursTable } from "./HoursTable";
import { Introductions } from "./Introductions";
import { Issues } from "./Issues";
import { IssueNote } from "./OptionCard";
import { PaidInfo, spotName } from "./Paid";
import { SaveButton } from "./SaveButton";
import { useNow } from "./state";
import { StreetMap } from "./StreetMap";
import { reloadSpots, useSpots } from "./useSpots";

export function PlacePage({ locale }: { locale: Locale }) {
  const id = useSearchParams().get("id");
  // 換地點時整個重來，不會把上一個地點的回報留在畫面上
  return isSpotId(id) ? <Loader key={id} locale={locale} id={id} /> : <Missing locale={locale} />;
}

function Missing({ locale }: { locale: Locale }) {
  const t = getCopy(locale);
  // 剛被隱藏的地點，標題原本是店名
  useEffect(() => {
    document.title = `${t.place.notFound} | ${BRAND}`;
  }, [t]);
  return (
    <>
      <h1 data-testid="place-missing">{t.place.notFound}</h1>
      <p><Link href={`/${locale}`}>{t.place.back}</Link></p>
    </>
  );
}

function Loader({ locale, id }: { locale: Locale; id: string }) {
  const t = getCopy(locale);
  const spots = useSpots();
  if (spots.status === "loading") return <p role="status" className="spot__wait">{t.results.loading}</p>;
  if (spots.status === "error" || !spots.data) return <p className="notice notice--warn" role="alert">{t.results.error} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button></p>;
  const spot = spots.data.spots.find((s) => s.id === id);
  return spot ? <Place locale={locale} spot={spot} all={spots.data} /> : <Missing locale={locale} />;
}

/** 地址與來源在另外的檔案，依 id 第一個字元分開放 */
function usePlaceChunk(id: string) {
  const [chunk, setChunk] = useState<{ release: string; address: string | null } | null>(null);
  useEffect(() => {
    let gone = false;
    void fetch(`/data/place/${id[0]}.json`).then(async (r) => {
      if (!r.ok) return;
      const c = (await r.json()) as PlaceChunk;
      if (!gone && c.p[id]) setChunk({ release: c.release, address: c.p[id][1] });
    }).catch(() => undefined);
    return () => { gone = true; };
  }, [id]);
  return chunk;
}

function useLive(id: string) {
  const [live, setLive] = useState<{ status: "loading" | "down" | "missing"; data: null } | { status: "ready"; data: SpotLive }>({ status: "loading", data: null });
  const latest = useRef(0);
  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const r = await fetch(`/api/spots/${id}`, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok && r.status !== 404) throw new Error(String(r.status));
      const data = (await r.json()) as SpotLive;
      // 連續送出兩次時，先問的可能比較晚回來，不能蓋掉新的
      if (mine !== latest.current) return;
      if (r.status === 404) return setLive({ status: "missing", data: null });
      setLive({ status: "ready", data });
    } catch {
      // 重新整理失敗時保留原本看得到的內容
      if (mine === latest.current) setLive((now) => (now.status === "ready" ? now : { status: "down", data: null }));
    }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 讀取完成後才更新
    void load();
  }, [load]);
  return { live, reload: load };
}

function mapLinks(name: string, address: string | null, s: SpotLite) {
  const q = encodeURIComponent(address ? `${name} ${address}` : `${name} ${s.lat},${s.lon}`);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: `https://maps.apple.com/?q=${encodeURIComponent(name)}&ll=${s.lat},${s.lon}`,
  };
}

function Place({ locale, spot, all }: { locale: Locale; spot: SpotLite; all: SpotsData }) {
  const t = getCopy(locale);
  const chunk = usePlaceChunk(spot.id);
  const { live, reload } = useLive(spot.id);
  const now = useNow();
  const name = spotName(spot, locale);
  const links = mapLinks(spot.name, chunk?.address ?? null, spot);
  const operator = spot.paid ? all.operators[spot.paid.operator] : undefined;
  const isRoom = spot.category === "room";
  const nearby = useMemo(() => (spot.paid?.room ? [] : rankRooms(all.spots, spot, new Date(now), null).filter((r) => r.meters <= RULES.splitMaxMeters).slice(0, 3)), [all.spots, spot, now]);
  useEffect(() => {
    document.title = `${name} | ${BRAND}`;
  }, [name]);
  useEffect(() => countUse("place"), []);
  // 介紹者從「我的介紹」過來時，直接帶到表單
  const ready = live.status === "ready";
  useEffect(() => {
    if (ready && window.location.hash === "#introduce") document.getElementById("introduce")?.scrollIntoView();
  }, [ready]);
  const data = live.data;
  // 剛被管理者隱藏：清單可能還是舊的
  if (live.status === "missing") return <Missing locale={locale} />;

  return (
    <>
      <div className="spot__head">
        <h1 data-testid="spot-name">{name}</h1>
        <p className="lede">{t.category[spot.category]}{locale === "en" ? ", " : "，"}{districtName(spot.district, locale !== "en")}</p>
        <p data-testid="address">{chunk ? chunk.address ?? t.place.noAddress : " "}</p>
        <p><SaveButton locale={locale} id={spot.id} name={spot.name} /></p>
        <p className="spot__links">
          <span>{t.place.openIn}</span>
          <a className="button" href={links.google} target="_blank" rel="noopener noreferrer">{t.place.google}</a>
          <a className="button" href={links.apple} target="_blank" rel="noopener noreferrer">{t.place.apple}</a>
        </p>
      </div>
      <IssueNote t={t} locale={locale} spot={data ?? spot} />
      {operator ? (
        <section aria-labelledby="paid-title">
          <h2 id="paid-title">{t.paid.title}</h2>
          <PaidInfo t={t} locale={locale} spot={spot} operator={operator} open={now ? openState(spot.paid!.hours, new Date(now)) : undefined} when={now ? new Date(now) : undefined} />
          <p className="hint">{t.paid.note}</p>
        </section>
      ) : null}
      {live.status === "loading" ? <p role="status">{t.place.loading}</p> : null}
      {live.status === "down" ? <p className="notice notice--warn" role="status" data-testid="live-down">{t.place.liveDown} <button type="button" className="button" onClick={reload}>{t.results.retry}</button></p> : null}
      {data ? (
        <>
          {isRoom ? null : (
            <>
              <section aria-labelledby="facts">
                <h2 id="facts">{t.place.facts}</h2>
                <dl className="sfacts">{QUESTIONS.map((q) => <FactRow key={q} locale={locale} question={q} fact={data.facts[q]} detail />)}</dl>
              </section>
              <section className="ask" aria-labelledby="ask">
                <h2 id="ask">{t.ask.title}</h2>
                <p>{t.ask.intro}</p>
                <Answers locale={locale} spotId={spot.id} answered={data.answered} onSaved={reload} />
              </section>
              <section aria-labelledby="hours">
                <h2 id="hours">{!data.hours && spot.paid?.hours ? t.place.hoursBookable : t.place.hours}</h2>
                {data.hours && data.hoursFrom ? <HoursTable t={t} locale={locale} hours={data.hours} from={data.hoursFrom} />
                  : spot.paid?.hours && operator ? <HoursTable t={t} locale={locale} hours={spot.paid.hours} official={operator.checked} />
                  : <p data-testid="hours-none">{t.place.hoursNone}</p>}
              </section>
              <Introductions locale={locale} spotId={spot.id} name={name} live={data} onSaved={reload} />
            </>
          )}
          <Issues locale={locale} spotId={spot.id} onSaved={reload} />
        </>
      ) : null}
      {nearby.length ? (
        <section aria-labelledby="nearby" data-testid="nearby-rooms">
          <h2 id="nearby">{t.paid.nearby}</h2>
          <p>{t.paid.nearbyHint}</p>
          <ul className="rows">
            {nearby.map((r) => (
              <li key={r.spot.id}>
                <div>
                  <Link prefetch={false} href={`/${locale}/place?id=${r.spot.id}`}>{spotName(r.spot, locale)}</Link>
                  <span className="hint">{t.paid.book}</span>
                </div>
                <span>{t.paid.meters(r.walkMinutes)} <span className="tag tag--estimate">{t.results.estimate}</span></span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <StreetMap locale={locale} start={null} center={spot} landmarks={all.landmarks} lines={[]}
        points={[{ id: spot.id, n: "", lat: spot.lat, lon: spot.lon, room: isRoom }]} />
      {chunk ? <p className="hint">{t.place.source(chunk.release)} <Link href={`/${locale}/sources`}>{t.place.sourceLink}</Link></p> : null}
      <p><Link href={`/${locale}`}>{t.place.back}</Link></p>
    </>
  );
}
