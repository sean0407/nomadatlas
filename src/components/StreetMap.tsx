"use client";
// 街道圖：圖磚是自己網站上的靜態檔（scripts/fetch-tiles.ts 產生），不向任何外部地圖服務請求，別人看不到使用者在找哪裡。
// 需要時才載入地圖程式；瀏覽器不支援或載入失敗時改用示意圖。
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import type { StyleSpecification } from "maplibre-gl";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import type { Origin } from "@/spots/rank";
import type { Landmark } from "@/spots/types";
import { SpotChart } from "./SpotChart";

export interface MapPoint {
  /** 對應清單裡的第幾個選擇；地點頁只有一個點，不標號 */
  n: number | "";
  lat: number;
  lon: number;
  room: boolean;
}

type Maplibre = typeof import("maplibre-gl");
let library: Promise<Maplibre> | null = null;

function loadLibrary(): Promise<Maplibre> {
  library ??= import("maplibre-gl").then((m) => {
    m.setWorkerUrl("/vendor/maplibre-gl-worker.mjs");
    // 圖磚以 gzip 檔存放，下載後在瀏覽器解開
    m.addProtocol("tiles", async (req, abort) => {
      const res = await fetch(`/tiles/${req.url.slice("tiles://".length)}.bin`, { signal: abort.signal });
      if (res.status === 404) return { data: new ArrayBuffer(0) };
      if (!res.ok || !res.body) throw new Error(`tile ${res.status}`);
      return { data: await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() };
    });
    return m;
  }).catch((e: unknown) => {
    library = null;
    throw e;
  });
  return library;
}

const FONT = ["Atkinson Hyperlegible Next Variable", "PingFang TC", "Noto Sans TC", "sans-serif"];

function style(locale: Locale, landmarks: Landmark[], lines: [Origin, Origin][]): StyleSpecification {
  const name = locale === "en" ? ["coalesce", ["get", "name:en"], ["get", "name"]] : ["coalesce", ["get", "name:zh-Hant"], ["get", "name"]];
  const width = (at12: number, at17: number) => ["interpolate", ["exponential", 1.5], ["zoom"], 12, at12, 17, at17];
  const road = (id: string, kinds: string[], color: string, w: unknown, minzoom = 0) =>
    ({ id, type: "line", source: "street", "source-layer": "roads", minzoom, filter: ["in", ["get", "kind"], ["literal", kinds]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": color, "line-width": w } });
  const halo = { "text-halo-color": "#ffffff", "text-halo-width": 1.6 };
  return {
    version: 8,
    sources: {
      street: { type: "vector", tiles: ["tiles://{z}/{x}/{y}"], minzoom: 10, maxzoom: 14, bounds: [121.45, 24.96, 121.67, 25.21] },
      stations: { type: "geojson", data: { type: "FeatureCollection", features: landmarks.map((m) => ({ type: "Feature", geometry: { type: "Point", coordinates: [m.lon, m.lat] }, properties: { name: locale === "en" ? m.en : m.zh } })) } },
      walks: { type: "geojson", data: { type: "FeatureCollection", features: lines.map(([a, b]) => ({ type: "Feature", geometry: { type: "LineString", coordinates: [[a.lon, a.lat], [b.lon, b.lat]] }, properties: {} })) } },
    },
    layers: [
      { id: "land", type: "background", paint: { "background-color": "#eef2f0" } },
      { id: "green", type: "fill", source: "street", "source-layer": "landuse", filter: ["in", ["get", "kind"], ["literal", ["park", "garden", "forest", "wood", "grass", "nature_reserve", "playground", "recreation_ground"]]], paint: { "fill-color": "#d9e6d8" } },
      { id: "water", type: "fill", source: "street", "source-layer": "water", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#c3dae3" } },
      road("rail", ["rail"], "#b3bfc3", 1.2, 12),
      road("path", ["path"], "#d5dcdb", width(0.4, 2), 15),
      road("minor-edge", ["minor_road"], "#cdd7d5", width(1.2, 13), 13),
      road("major-edge", ["major_road", "highway"], "#b5c3c2", width(3, 22)),
      road("minor", ["minor_road"], "#ffffff", width(0.7, 11), 13),
      road("major", ["major_road", "highway"], "#ffffff", width(2, 19)),
      { id: "road-name", type: "symbol", source: "street", "source-layer": "roads", minzoom: 14, filter: ["in", ["get", "kind"], ["literal", ["major_road", "minor_road"]]], layout: { "symbol-placement": "line", "text-field": name, "text-font": FONT, "text-size": 12, "symbol-spacing": 280 }, paint: { "text-color": "#4a5f6c", ...halo } },
      { id: "walks", type: "line", source: "walks", layout: { "line-cap": "round" }, paint: { "line-color": "#18303f", "line-width": 2.5, "line-dasharray": [1, 2] } },
      { id: "station", type: "circle", source: "stations", paint: { "circle-radius": 4, "circle-color": "#ffffff", "circle-stroke-color": "#18303f", "circle-stroke-width": 2 } },
      { id: "station-name", type: "symbol", source: "stations", layout: { "text-field": ["get", "name"], "text-font": FONT, "text-size": 13, "text-anchor": "left", "text-offset": [0.6, 0], "text-max-width": 9 }, paint: { "text-color": "#18303f", ...halo } },
    ],
  } as unknown as StyleSpecification;
}

interface Props {
  locale: Locale;
  /** 出發點；選了行政區時沒有出發點 */
  start: Origin | null;
  center: Origin;
  points: MapPoint[];
  /** 從工作地點走去會議室 */
  lines: [Origin, Origin][];
  landmarks: Landmark[];
}

export function StreetMap({ locale, start, center, points, lines, landmarks }: Props) {
  const t = getCopy(locale);
  const box = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  // 內容一樣就不重建地圖（父層每 30 秒會重新計算一次）
  const key = JSON.stringify([locale, start, points, lines]);

  useEffect(() => {
    let gone = false;
    let map: import("maplibre-gl").Map | null = null;
    void loadLibrary().then((m) => {
      if (gone || !box.current) return;
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const bounds = new m.LngLatBounds();
      for (const p of [...points, ...(start ? [start] : [])]) bounds.extend([p.lon, p.lat]);
      map = new m.Map({
        container: box.current, style: style(locale, landmarks, lines), bounds, fitBoundsOptions: { padding: 46, maxZoom: 16 }, minZoom: 10, maxZoom: 18,
        maxBounds: [[121.35, 24.86], [121.77, 25.31]], attributionControl: false, dragRotate: false, pitchWithRotate: false,
        // 滾輪與單指都留給捲動頁面；手機用兩指移動和縮放
        scrollZoom: false, dragPan: !touch,
        locale: { "NavigationControl.ZoomIn": t.map.zoomIn, "NavigationControl.ZoomOut": t.map.zoomOut, "Map.Title": t.map.label },
      });
      map.touchZoomRotate.disableRotation();
      map.addControl(new m.NavigationControl({ showCompass: false }), "top-right");
      if (start) {
        const e = document.createElement("div");
        e.className = "map-start";
        e.textContent = t.map.start;
        new m.Marker({ element: e, anchor: "bottom", offset: [0, -8] }).setLngLat([start.lon, start.lat]).addTo(map);
        const dot = document.createElement("div");
        dot.className = "map-dot";
        new m.Marker({ element: dot }).setLngLat([start.lon, start.lat]).addTo(map);
      }
      for (const p of points) {
        const e = document.createElement("div");
        e.className = p.room ? "map-mark map-mark--room" : "map-mark";
        e.textContent = String(p.n);
        new m.Marker({ element: e }).setLngLat([p.lon, p.lat]).addTo(map);
      }
      map.once("idle", () => { if (!gone) setStatus("ready"); });
    }).catch(() => { if (!gone) setStatus("failed"); });
    return () => {
      gone = true;
      map?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (status === "failed") return <SpotChart locale={locale} origin={center} points={points} landmarks={landmarks} rings={start !== null} />;
  return (
    <figure className="street-map" data-testid="street-map" data-status={status}>
      <div ref={box} className="street-map__box" />
      <figcaption className="hint">
        {points.some((p) => p.room) && points.some((p) => !p.room) ? <span>{t.map.legend} </span> : null}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">{t.map.credit}</a>
      </figcaption>
    </figure>
  );
}
