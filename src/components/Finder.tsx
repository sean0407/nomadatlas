"use client";
// 找地方：要做什麼 → 在哪裡 → 3 個選擇。全部在瀏覽器裡計算，位置與會議時間不會送到伺服器。
import { useEffect, useMemo, useRef, useState } from "react";
import { getCopy } from "@/i18n";
import { INTL_LOCALE, type Locale } from "@/i18n/locales";
import { DEFAULT_STAY, DISTRICTS, MODES, QUESTIONS, STAYS, districtName, isQuestion, type Mode, type Question, type Stay } from "@/spots/config";
import { decide, minutesUntil, parseAt } from "@/spots/decide";
import { candidates, isOutside, resolveNear } from "@/spots/origin";
import type { Origin } from "@/spots/rank";
import { ModeTabs, TimeRail, type Change } from "./Ask";
import { CityMap, aroundNear } from "./CityMap";
import { countUse } from "./count";
import { Icon } from "./Icon";
import { askPosition } from "./position";
import { Results, ResultsSkeleton } from "./Results";
import { currentSearch, pushSearch, replaceSearch, useNow, useSearch } from "./state";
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
  // 停留時間只有「工作」看得到、改得了；其他情況用預設值，不套用看不到的設定
  const stay = mode === "work" ? parseStay(params.get("stay")) : DEFAULT_STAY;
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
  /** 首頁地圖或選單選到的地方，按了按鈕才前往 */
  const [picked, setPicked] = useState("");
  const batch = Math.max(0, Math.floor(Number(params.get("batch"))) || 0);
  const near = useMemo(() => (spots.data ? resolveNear(nearId, spots.data, here) : null), [nearId, spots.data, here]);
  const decision = useMemo(
    () => (near && spots.data && now
      ? decide({ places: candidates(near, spots.data), all: spots.data.spots, origin: near.origin, ask: { mode, needs, stay, at }, now: new Date(now), fromOrigin: near.kind !== "district" })
      : null),
    [near, spots.data, mode, needs, stay, at, now],
  );
  const choice = useMemo(() => (spots.data && picked ? resolveNear(picked, spots.data, null) : null), [picked, spots.data]);
  const around = useMemo(() => aroundNear(choice, spots.data), [choice, spots.data]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);
  const showResults = near != null || (nearId != null && nearId !== "me" && spots.status !== "ready");

  useEffect(() => {
    if (moveFocus.current && (decision || !showResults)) {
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

  const update: Change = (key, value) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value);
    else p.delete(key);
    p.delete("batch");
    replaceSearch(p);
  };
  const go = (id: string | null) => {
    request.current++;
    setLocating(false);
    const p = new URLSearchParams(currentSearch());
    if (id) p.set("near", id);
    else p.delete("near");
    p.delete("batch");
    moveFocus.current = true;
    setProblem(null);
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

  const past = mode !== "work" && at !== null && now > 0 && minutesUntil(at, new Date(now)) === "past";
  const modes = <ModeTabs t={t} mode={mode} onChange={update} />;
  const rail = <TimeRail t={t} mode={mode} now={now} at={past ? null : at} stay={stay} visit={visit} onChange={update} />;
  const pastNote = past ? <p className="notice" role="status" data-testid="at-past">{t.form.atPast}</p> : null;

  if (showResults) {
    if (!spots.data && spots.status === "loading") return <ResultsSkeleton locale={locale} />;
    return (
      <Results
        t={t} locale={locale} headingRef={headingRef} controls={<>{modes}{rail}{pastNote}</>} decision={decision} near={near} mode={mode} at={past ? null : at}
        needs={mode === "mix" ? needs.filter((q) => q !== "calls") : mode === "meet" ? [] : needs} rawNeeds={needs} onNeeds={update} stay={stay} now={now}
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

  const zh = locale !== "en";
  const names = [...(spots.data?.landmarks ?? [])].sort((a, b) => (zh ? a.zh.localeCompare(b.zh, INTL_LOCALE[locale]) : a.en.localeCompare(b.en)));
  const choiceName = choice?.kind === "station" ? (zh ? choice.station.zh : choice.station.en) : choice?.kind === "district" ? districtName(choice.district, zh) : null;
  return (
    <div className="finder" data-testid="finder">
      <CityMap t={t} locale={locale} data={spots.data} mode={mode} near={choice} around={around} onPick={setPicked} />
      <div className="finder__panel">
        <h1 ref={headingRef} tabIndex={-1}>{t.title}</h1>
        {modes}
        {mode === "work" ? null : rail}
        {pastNote}
        <div className="finder__where">
          {choiceName ? (
            <button type="button" className="button button--primary button--big" onClick={() => go(picked)} data-testid="go">{t.form.go(choiceName)}</button>
          ) : null}
          <button type="button" className={choiceName ? "button" : "button button--primary button--big"} onClick={locate} disabled={locating} aria-busy={locating} data-testid="locate">
            <Icon name="locate" />{locating ? t.form.locating : t.form.locate}
          </button>
          <label className="picker">
            <span className="visually-hidden">{t.form.station}</span>
            <select value={picked} data-testid="station" disabled={!names.length} onChange={(e) => { setProblem(null); setPicked(e.target.value); }}>
              <option value="">{t.form.station}</option>
              <optgroup label={t.form.stations}>{names.map((m) => <option key={m.id} value={m.id}>{zh ? m.zh : m.en}</option>)}</optgroup>
              <optgroup label={t.form.districts}>{DISTRICTS.map((d) => <option key={d.id} value={d.id}>{districtName(d.id, zh)}</option>)}</optgroup>
            </select>
            <Icon name="more" />
          </label>
        </div>
        <p role="status" className="visually-hidden" data-testid="around">{choiceName && around ? t.city.around(choiceName, around.seats.length, around.rooms.length, choice?.kind === "district") : ""}</p>
        <p role="status" className={problem ? "notice notice--warn" : "visually-hidden"} data-testid="locate-problem">{problem ? t.form[problem] : ""}</p>
        {nearId === "me" && !here && !problem && !locating ? <p className="notice" data-testid="location-gone">{t.form.gone}</p> : null}
        {spots.status === "error" ? (
          <p className="notice notice--warn" role="alert">{t.results.error} <button type="button" className="button" onClick={reloadSpots}>{t.results.retry}</button></p>
        ) : null}
        <p className="hint">{t.form.privacy}</p>
      </div>
    </div>
  );
}
