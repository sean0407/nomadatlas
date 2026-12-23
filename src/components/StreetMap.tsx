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
import { mergePoints, type MapPoint } from "./mapPoints";
import { SpotChart } from "./SpotChart";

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

/** 每次都建立新的畫布來測試會佔用瀏覽器有限的繪圖資源，所以只測一次 */
let webgl: boolean | null = null;
const hasWebgl = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));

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
      { id: "land", type: "background", paint: { "background-color": "#e4ecea" } },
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
  /** 目前展開或滑過的選擇，標記會放大 */
  active?: readonly string[];
  /** 點標記時展開對應的選擇；沒給時標記不能點 */
  onPick?: (id: string) => void;
}

export function StreetMap({ locale, start, center, points: all, lines, landmarks, active = [], onPick }: Props) {
  const t = getCopy(locale);
  const points = mergePoints(all, locale === "en" ? ", " : "、");
  const box = useRef<HTMLDivElement>(null);
  const marks = useRef(new Map<string, HTMLElement>());
  // 標記只在地圖重建時產生，按下時要用最新的處理方式
  const pick = useRef(onPick);
  useEffect(() => { pick.current = onPick; });
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [drawn, setDrawn] = useState(0);
  const activeKey = active.join();
  useEffect(() => {
    for (const [id, e] of marks.current) e.toggleAttribute("data-active", activeKey.split(",").includes(id));
  }, [activeKey, drawn]);
  // 內容一樣就不重建地圖（父層每 30 秒會重新計算一次）
  const key = JSON.stringify([locale, start, points, lines]);

  useEffect(() => {
    let gone = false;
    let map: import("maplibre-gl").Map | null = null;
    let watch: ResizeObserver | null = null;
    void loadLibrary().then((m) => {
      if (gone || !box.current) return;
      // 沒有 WebGL 時地圖程式不會丟出錯誤，只會留下空白
      if (!hasWebgl()) throw new Error("webgl");
      if (typeof DecompressionStream === "undefined") throw new Error("gzip"); // 解不開圖磚
      const touch = window.matchMedia("(pointer: coarse)").matches;
      const bounds = new m.LngLatBounds();
      for (const p of [...points, ...(start ? [start] : [])]) bounds.extend([p.lon, p.lat]);
      const view = { padding: { top: 44, bottom: 44, left: 58, right: 58 }, maxZoom: 16 };
      map = new m.Map({
        container: box.current, style: style(locale, landmarks, lines), bounds, fitBoundsOptions: view, minZoom: 10, maxZoom: 18,
        maxBounds: [[121.35, 24.86], [121.77, 25.31]], attributionControl: false, dragRotate: false, pitchWithRotate: false,
        // 滾輪與單指都留給捲動頁面；手機用兩指移動和縮放
        scrollZoom: false, dragPan: !touch,
        locale: { "NavigationControl.ZoomIn": t.map.zoomIn, "NavigationControl.ZoomOut": t.map.zoomOut, "Map.Title": t.map.label },
      });
      map.touchZoomRotate.disableRotation();
      // 容器尺寸變了就重畫；使用者還沒動過地圖時，也重新把所有標記放進畫面
      let moved = false;
      map.on("movestart", (e) => { if ("originalEvent" in e && e.originalEvent) moved = true; });
      watch = new ResizeObserver(() => {
        map?.resize();
        if (!moved) map?.fitBounds(bounds, { ...view, animate: false });
      });
      watch.observe(box.current);
      map.addControl(new m.NavigationControl({ showCompass: false }), "top-right");
      if (start) {
        // 從捷運站出發時，地圖上已經有站名
        if (!landmarks.some((l) => l.lat === start.lat && l.lon === start.lon)) {
          const e = document.createElement("div");
          e.className = "map-start";
          e.textContent = t.map.start;
          new m.Marker({ element: e, anchor: "bottom", offset: [0, -8] }).setLngLat([start.lon, start.lat]).addTo(map);
        }
        const dot = document.createElement("div");
        dot.className = "map-dot";
        new m.Marker({ element: dot }).setLngLat([start.lon, start.lat]).addTo(map);
      }
      const found = new Map<string, HTMLElement>();
      for (const p of points) {
        const e = document.createElement(onPick ? "button" : "div");
        e.className = p.room ? "map-mark map-mark--room" : "map-mark";
        e.textContent = String(p.n);
        if (onPick) {
          e.setAttribute("type", "button");
          e.setAttribute("aria-label", t.map.open(String(p.n)));
          e.addEventListener("click", (x) => { x.stopPropagation(); pick.current?.(p.id); });
        }
        found.set(p.id, e);
        new m.Marker({ element: e }).setLngLat([p.lon, p.lat]).addTo(map);
      }
      marks.current = found;
      setDrawn((x) => x + 1);
      let errors = 0;
      map.on("error", () => { errors++; });
      // 圖磚大多載入失敗時，只剩底色的地圖沒有用處
      map.once("idle", () => { if (!gone) setStatus(errors > 2 ? "failed" : "ready"); });
    }).catch(() => { if (!gone) setStatus("failed"); });
    return () => {
      gone = true;
      watch?.disconnect();
      map?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (status === "failed") {
    return (
      <div>
        <SpotChart locale={locale} origin={center} points={points} landmarks={landmarks} rings={start !== null} />
        <p className="hint" data-testid="map-failed">{t.map.failed}</p>
      </div>
    );
  }
  return (
    <figure className="street-map" data-testid="street-map" data-status={status}>
      <div ref={box} className="street-map__box" />
      <figcaption><a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">{t.map.credit}</a></figcaption>
    </figure>
  );
}
