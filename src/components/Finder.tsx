"use client";
// 找地方：要做什麼 → 在哪裡 → 3 個選擇。全部在瀏覽器裡計算，位置與會議時間不會送到伺服器。
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { getCopy, type Copy } from "@/i18n";
import { INTL_LOCALE, type Locale } from "@/i18n/locales";
import { DEFAULT_STAY, DISTRICTS, MODES, QUESTIONS, RULES, STAYS, districtName, isQuestion, type Mode, type Question, type Stay } from "@/spots/config";
import { decide, minutesUntil, parseAt, type Decision } from "@/spots/decide";
import { candidates, isOutside, resolveNear, type Near } from "@/spots/origin";
import { effectiveNeeds, type Origin } from "@/spots/rank";
import { confirmedNeeds, hasConfirmed } from "@/spots/reason";
import type { SpotsData } from "@/spots/types";
import { countUse } from "./count";
import { OptionCard, optionPoints } from "./OptionCard";
import { askPosition } from "./position";
import { pushSearch, replaceSearch, useNow, useSearch } from "./state";
import { StreetMap } from "./StreetMap";
import { loadedSpots, reloadSpots, useSpots } from "./useSpots";

/** 目前位置只放在這個分頁的記憶體：去看地點頁再回來還在，重新整理就沒有了 */
let lastHere: Origin | null = null;

const parseNeeds = (s: string | null): Question[] => QUESTIONS.filter((q) => (s ?? "").split(",").filter(isQuestion).includes(q));
const parseStay = (s: string | null): Stay => STAYS.find((x) => String(x) === s) ?? DEFAULT_STAY;
const parseMode = (s: string | null): Mode => MODES.find((x) => x === s) ?? "work";

export function Finder({ locale }: { locale: Locale }) {
  return <FinderView locale={locale} search={useSearch()} />;
}

/** 建置靜態頁時也用這個畫面（沒有查詢字串），程式還沒載入就看得到內容 */
export function FinderView({ locale, search }: { locale: Locale; search: string }) {
  const t = getCopy(locale);
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const mode = parseMode(params.get("mode"));
  const at = parseAt(params.get("at"));
  const stay = parseStay(params.get("stay"));
  const needs = useMemo(() => parseNeeds(params.get("needs")), [params]);
  const nearId = params.get("near");
  const spots = useSpots();
  const now = useNow();
  const [locating, setLocating] = useState(false);
  const [problem, setProblem] = useState<"denied" | "failed" | "outside" | null>(null);
  const [here, setHere] = useState<Origin | null>(() => lastHere);
  /** 目前這次定位；選了別的位置、上一頁或離開頁面後，晚到的定位結果就不算了 */
  const request = useRef(0);
  /** 上一頁會換回舊的時間；重建輸入框，畫面才會和網址一致 */
  const [visit, setVisit] = useState(0);
  const batch = Math.max(0, Math.floor(Number(params.get("batch"))) || 0);
  const near = useMemo(() => (spots.data ? resolveNear(nearId, spots.data, here) : null), [nearId, spots.data, here]);
  const decision = useMemo(
    () => (near && spots.data && now
      ? decide({ places: candidates(near, spots.data), all: spots.data.spots, origin: near.origin, ask: { mode, needs, stay, at }, now: new Date(now), fromOrigin: near.kind !== "district" })
      : null),
    [near, spots.data, mode, needs, stay, at, now],
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const showResults = near != null || (nearId != null && nearId !== "me" && spots.status !== "ready");

  useEffect(() => {
    if (showResults && moveFocus.current && decision) {
      moveFocus.current = false;
      headingRef.current?.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    }
  }, [showResults, decision, batch]);

  useEffect(() => {
    const id = request;
    const cancel = () => {
      id.current++;
      setLocating(false);
      setVisit((v) => v + 1);
    };
    window.addEventListener("popstate", cancel);
    return () => {
      id.current++;
      window.removeEventListener("popstate", cancel);
    };
  }, []);

  /** 用鍵盤選車站時，按方向鍵只是在看選項，按了按鈕才前往 */
  const [station, setStation] = useState("");
  const byKey = useRef(false);

  const update = (key: "mode" | "at" | "stay" | "needs", value: string) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    p.delete("batch");
    replaceSearch(p);
  };
  const go = (id: string | null) => {
    request.current++;
    setLocating(false);
    const p = new URLSearchParams(window.location.search);
    if (id) p.set("near", id);
    else p.delete("near");
    p.delete("batch");
    moveFocus.current = id != null;
    setProblem(null);
    setStation("");
    pushSearch(p);
    if (id) countUse(`find_${mode}`);
  };
  const locate = async () => {
    setLocating(true);
    setProblem(null);
    const mine = ++request.current;
    // 地點清單還沒到時先等它，才知道使用者是不是在涵蓋範圍內
    const [r, data] = await Promise.all([askPosition(), loadedSpots()]);
    if (mine !== request.current) return;
    setLocating(false);
    if (!r.ok) return setProblem(r.reason);
    if (!data) return; // 清單沒有載入成功，畫面上已經有說明與「再試一次」
    if (isOutside(r.position, data)) return setProblem("outside");
    lastHere = { lat: r.position.lat, lon: r.position.lon };
    setHere(lastHere);
    go("me");
  };

  const shownNeeds = mode === "mix" ? QUESTIONS.filter((q) => q !== "calls") : QUESTIONS;
  const past = mode !== "work" && at !== null && now > 0 && minutesUntil(at, new Date(now)) === "past";
  const conditions = (
    <div className="finder__conditions">
      <fieldset>
        <legend>{t.form.mode}</legend>
        <div className="choices choices--mode">
          {MODES.map((m) => (
            <label key={m} className="choice">
              <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => update("mode", m === "work" ? "" : m)} data-testid={`mode-${m}`} />
              <span>{t.form.modes[m]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {mode === "work" ? null : (
        <div className="field finder__at">
          <label htmlFor="at">{t.form.at}</label>
          <input key={visit} id="at" type="time" className="input" defaultValue={at ?? ""} aria-describedby="at-hint" onChange={(e) => update("at", e.target.value)} data-testid="at" />
          <p className="hint" id="at-hint">{t.form.atHint}</p>
          {past ? <p className="notice" role="status" data-testid="at-past">{t.form.atPast}</p> : null}
        </div>
      )}
      {mode === "meet" ? null : (
        <>
          <fieldset>
            <legend>{t.form.stay}</legend>
            <div className="choices">
              {STAYS.map((s) => (
                <label key={s} className="choice">
                  <input type="radio" name="stay" value={s} checked={stay === s} onChange={() => update("stay", String(s))} />
                  <span>{t.form.stays[s]}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t.form.needs}</legend>
            <div className="choices">
              {shownNeeds.map((q) => (
                <label key={q} className="choice">
                  <input type="checkbox" value={q} checked={needs.includes(q)} data-testid={`need-${q}`}
                    onChange={(e) => update("needs", QUESTIONS.filter((x) => (x === q ? e.target.checked : needs.includes(x))).join(","))} />
                  <span>{t.needs[q]}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </>
      )}
    </div>
  );

  if (showResults) {
    return (
      <Results
        t={t} locale={locale} headingRef={headingRef} conditions={conditions} decision={decision} near={near} mode={mode} at={past ? null : at} past={past}
        needs={mode === "mix" ? needs.filter((q) => q !== "calls") : mode === "meet" ? [] : needs} stay={stay} now={now}
        data={spots.data} live={spots.live} status={spots.status} onChange={() => go(null)}
        batch={batch}
        onBatch={(n) => {
          const p = new URLSearchParams(params);
          if (n) p.set("batch", String(n));
          else p.delete("batch");
          moveFocus.current = true;
          pushSearch(p);
        }}
      />
    );
  }

  const landmarks = spots.data?.landmarks ?? [];
  const names = [...landmarks].sort((a, b) => (locale === "en" ? a.en.localeCompare(b.en) : a.zh.localeCompare(b.zh, INTL_LOCALE[locale])));
  return (
    <div className="finder" data-testid="finder">
      <div className="page-title">
        <h1>{t.title}</h1>
        <p className="lede">{t.lede}</p>
      </div>
      {conditions}
      <section className="finder__where" aria-labelledby="where">
        <h2 id="where">{t.form.where}</h2>
        <button type="button" className="button button--primary button--big" onClick={locate} disabled={locating} data-testid="locate">
          {locating ? t.form.locating : t.form.locate}
        </button>
        <p className="hint">{t.form.privacy}</p>
        <p role="status" className={problem ? "notice notice--warn" : "visually-hidden"} data-testid="locate-problem">{problem ? t.form[problem] : ""}</p>
        {nearId === "me" && !here && !problem && !locating ? <p className="notice" data-testid="location-gone">{t.form.gone}</p> : null}
        {spots.status === "error" ? (
          <p className="notice notice--warn">
            {t.results.error} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button>
          </p>
        ) : null}
        <div className="field finder__station">
          <label htmlFor="station">{t.form.station}</label>
          <div className="finder__pick">
            <select id="station" value={station} data-testid="station" disabled={!names.length}
              onPointerDown={() => { byKey.current = false; }} onKeyDown={(e) => { if (e.key !== "Tab") byKey.current = true; }}
              onChange={(e) => (byKey.current || !e.target.value ? setStation(e.target.value) : go(e.target.value))}>
              <option value="">{t.form.stationPick}</option>
              {names.map((m) => <option key={m.id} value={m.id}>{locale === "en" ? m.en : m.zh}</option>)}
            </select>
            {station ? <button type="button" className="button button--primary" onClick={() => go(station)} data-testid="station-go">{t.form.stationGo}</button> : null}
          </div>
        </div>
        <fieldset>
          <legend>{t.form.district}</legend>
          <div className="choices">
            {DISTRICTS.map((d) => (
              <button key={d.id} type="button" className="choice-button" onClick={() => go(d.id)} data-testid={`district-${d.id}`}>{districtName(d.id, locale !== "en")}</button>
            ))}
          </div>
        </fieldset>
      </section>
    </div>
  );
}

function Results({ t, locale, headingRef, conditions, decision, near, mode, at, past, needs, stay, now, data, live, status, batch, onBatch, onChange }: {
  t: Copy; locale: Locale; headingRef: React.RefObject<HTMLHeadingElement | null>; conditions: React.ReactNode;
  decision: Decision | null; near: Near | null; mode: Mode; at: string | null; past: boolean; needs: Question[]; stay: Stay; now: number; data: SpotsData | null; live: boolean;
  status: "loading" | "error" | "ready"; batch: number; onBatch: (n: number) => void; onChange: () => void;
}) {
  const want = mode === "meet" ? [] : effectiveNeeds(needs, stay);
  const options = decision?.options ?? null;
  const shown = options?.slice(batch * RULES.picks, (batch + 1) * RULES.picks) ?? [];
  const inDistrict = near?.kind === "district";
  const heading = !near ? t.title
    : near.kind === "me" ? t.results.heading.me
    : near.kind === "station" ? t.results.heading.station(locale === "en" ? near.station.en : near.station.zh)
    : t.results.heading.district(districtName(near.district, locale !== "en"));
  const places = shown.map((o) => o.pick.spot);
  const nothing = mode === "work" && live && shown.length > 0 && (want.length ? places.every((s) => confirmedNeeds(s, want) === 0) : !places.some(hasConfirmed));
  const unknownHours = shown.filter((o) => o.kind !== "room" && o.kind !== "meet").map((o) => o.pick.open.state === "unknown");
  const comma = locale === "en" ? ", " : "、";
  const summary = [t.form.modes[mode], ...(mode !== "work" && at ? [at] : []), ...(mode === "meet" ? [] : [t.form.stays[stay], ...needs.map((q) => t.needs[q])])].join(comma);
  const points = shown.flatMap((o, i) => optionPoints(o, batch * RULES.picks + i + 1));
  return (
    <div className="results" data-testid="results">
      <div className="results__head">
        <h1 ref={headingRef} tabIndex={-1}>{heading}</h1>
        <button type="button" className="button button--quiet" onClick={onChange} data-testid="change-location">{t.results.change}</button>
      </div>
      <details className="results__conditions" data-testid="conditions">
        <summary>
          <span>{summary}</span>
          <span className="results__change">{t.results.edit}</span>
        </summary>
        {conditions}
      </details>
      {past ? <p className="notice" role="status">{t.form.atPast}</p> : null}
      {status === "loading" && !options ? <p role="status">{t.results.loading}</p> : null}
      {status === "error" ? (
        <p className="notice notice--warn" role="alert">
          {t.results.error} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button>
        </p>
      ) : null}
      {status === "ready" && !live ? <p className="notice notice--warn" role="status" data-testid="live-down">{t.results.liveDown} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button></p> : null}
      {options && !shown.length ? <p className="notice">{options.length ? t.results.end : t.results.empty}</p> : null}
      {nothing ? (
        <p className="notice" data-testid="none-confirmed">{places.some((s) => (want.length ? want : QUESTIONS).some((q) => s.facts[q])) ? t.results.noneMatch : want.length === 0 || batch > 0 ? t.results.noneConfirmedAny : inDistrict ? t.results.noneConfirmedDistrict : t.results.noneConfirmed}</p>
      ) : null}
      {live && decision && !decision.hasCalls && decision.hasRooms && batch === 0 ? <p className="notice" data-testid="no-calls">{t.results.noCalls}</p> : null}
      {decision && !decision.hasRooms && batch === 0 ? <p className="notice" data-testid="no-rooms">{decision.roomsClosed ? t.results.roomsClosed : t.results.noRooms}</p> : null}
      {near && data && shown.length ? (
        <div className="results__body">
          <div>
            <ol className="picks" data-testid="picks" start={batch * RULES.picks + 1}>
              {shown.map((o, i) => <OptionCard key={`${o.kind}-${o.pick.spot.id}`} t={t} locale={locale} option={o} n={batch * RULES.picks + i + 1} want={want} inDistrict={inDistrict} operators={data.operators} at={at} now={now} />)}
            </ol>
            {unknownHours.some(Boolean) ? <p className="notice" data-testid="hours-unknown">{unknownHours.every(Boolean) ? t.results.hoursUnknown : t.results.hoursSomeUnknown}</p> : null}
            {shown.some((o) => o.kind === "split" || o.pick.spot.paid) ? <p className="notice" data-testid="paid-note">{t.paid.note}</p> : null}
          </div>
          <StreetMap locale={locale} start={inDistrict ? null : near.origin} center={near.origin} points={points} landmarks={data.landmarks}
            lines={shown.flatMap((o) => (o.kind === "split" ? [[pos(o.pick.spot), pos(o.room.spot)] as [Origin, Origin]] : []))} />
        </div>
      ) : null}
      {options ? (
        <div className="results__more">
          {options.length > (batch + 1) * RULES.picks ? (
            <button type="button" className="button button--primary" onClick={() => onBatch(batch + 1)} data-testid="more">{t.results.more}</button>
          ) : null}
          {batch > 0 ? <button type="button" className="button button--quiet" onClick={() => onBatch(0)}>{t.results.restart}</button> : null}
          <Link href={`/${locale}/how`}>{t.results.how}</Link>
        </div>
      ) : null}
      <p className="hint">{t.results.source} <Link href={`/${locale}/sources`}>{t.place.sourceLink}</Link></p>
    </div>
  );
}

const pos = ({ lat, lon }: Origin): Origin => ({ lat, lon });
