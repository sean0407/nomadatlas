"use client";
// 首頁的台北點圖：每個點都是清單裡的一個地方。滑過或點一下，圈就移到最近的捷運站，數量跟著變。
// 只是輔助：同樣的選擇都能用旁邊的選單完成，所以螢幕閱讀器略過這張圖。
import { useMemo, useRef, useState } from "react";
import type { Copy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { formatNumber } from "@/lib/format";
import type { Mode } from "@/spots/config";
import { FRAME_H, FRAME_W, RING_R, aroundStation, inDistrict, nearestStation, stationLabels, toFrame, type Around } from "@/spots/city";
import type { Near } from "@/spots/origin";
import type { Landmark, SpotLite, SpotsData } from "@/spots/types";
import water from "@/spots/water.json";

/** 長度是 0 的線段加上圓頭或方頭，就是一個點；三千個點只要一條路徑 */
const dots = (spots: readonly SpotLite[]) => spots.map((s) => `M${toFrame(s).join(" ")}h0`).join("");
const place = (x: number, y: number) => ({ "--x": x / FRAME_W, "--y": y / FRAME_H }) as React.CSSProperties;

export function CityMap({ t, locale, data, mode, near, around, onPick }: { t: Copy; locale: Locale; data: SpotsData | null; mode: Mode; near: Near | null; around: Around | null; onPick: (id: string) => void }) {
  const frame = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<Landmark | null>(null);
  const [touched, setTouched] = useState(false);
  const name = (m: Landmark) => (locale === "en" ? m.en : m.zh);
  const all = useMemo(() => (data ? { seats: dots(data.spots.filter((s) => s.category !== "room")), rooms: dots(data.spots.filter((s) => s.paid?.room)) } : null), [data]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- name 只跟語言有關
  const labels = useMemo(() => (data ? stationLabels(data.landmarks, data.spots, name) : []), [data, locale]);
  const station = hover ?? (near?.kind === "station" ? near.station : null);
  const shown = useMemo(() => (hover && data ? aroundStation(data.spots, hover) : around), [hover, data, around]);
  const at = station ? toFrame(station) : null;

  const find = (e: React.PointerEvent | React.MouseEvent) => {
    if (!data || !frame.current) return null;
    const r = frame.current.getBoundingClientRect();
    return nearestStation(data.landmarks, ((e.clientX - r.left) / r.width) * FRAME_W, ((e.clientY - r.top) / r.height) * FRAME_H);
  };
  return (
    <div className="city" data-mode={mode}>
      <div className="city__touch" data-testid="city" aria-hidden="true"
      onPointerMove={(e) => setHover(find(e))} onPointerDown={(e) => setHover(find(e))} onPointerLeave={() => setHover(null)} onPointerCancel={() => setHover(null)}
      onClick={(e) => { const m = find(e); setHover(null); setTouched(true); if (m) onPick(m.id); }}>
      <svg ref={frame} className="city__frame" viewBox={`0 0 ${FRAME_W} ${FRAME_H}`}>
        <path d={water.d} className="city__water" />
        {all ? <><path d={all.seats} className="city__seats" /><path d={all.rooms} className="city__rooms" /></> : null}
        {shown ? <><path d={dots(shown.seats)} className="city__seats city__seats--in" /><path d={dots(shown.rooms)} className="city__rooms city__rooms--in" /></> : null}
        {data ? <path d={data.landmarks.map((m) => `M${toFrame(m).join(" ")}h0`).join("")} className="city__stations" /> : null}
        {at ? <circle r={RING_R} className="city__ring" style={{ transform: `translate(${at[0]}px, ${at[1]}px)` }} /> : null}
      </svg>
      {labels.filter((l) => l.station.id !== station?.id).map((l) => (
        <span key={l.station.id} className={`city__label${l.left ? " city__label--left" : ""}${l.wide ? " city__label--wide" : ""}`} style={place(...toFrame(l.station))}>{name(l.station)}</span>
      ))}
      {station && at && shown ? (
        <span className={at[1] < FRAME_H * 0.3 ? "city__tip city__tip--below" : "city__tip"} style={place(...at)}>
          <strong>{name(station)}</strong>
          <span className="city__count"><i className="dot" />{formatNumber(shown.seats.length, locale)}<i className="square" />{formatNumber(shown.rooms.length, locale)}</span>
        </span>
      ) : null}
      {data && !touched && !near ? <span className="city__hint">{t.city.hint}</span> : null}
      </div>
      <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">{t.map.credit}</a>
    </div>
  );
}

/** 選了行政區時，圈不適用，改把整區的點變深 */
export const aroundNear = (near: Near | null, data: SpotsData | null): Around | null =>
  !near || !data ? null : near.kind === "district" ? inDistrict(data.spots, near.district) : aroundStation(data.spots, near.origin);
