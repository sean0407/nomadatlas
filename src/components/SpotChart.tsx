// 示意圖：街道圖載入不了時的替代。以出發點為中心，畫出方位與估算的走路時間。
import { RULES } from "@/spots/config";
import { metersBetween } from "@/spots/decide";
import type { Origin } from "@/spots/rank";
import { walkMinutes } from "@/spots/rank";
import type { Landmark } from "@/spots/types";
import type { Locale } from "@/i18n/locales";
import { getCopy } from "@/i18n";
import type { MapPoint } from "./mapPoints";

const SIZE = 340;
const MID = SIZE / 2;
const EDGE = MID - 24;

function offset(o: Origin, p: { lat: number; lon: number }) {
  return { x: (p.lon - o.lon) * 111_195 * Math.cos((o.lat * Math.PI) / 180), y: (o.lat - p.lat) * 111_195 };
}

/** 標記太近會疊在一起：沿著連線方向推開 */
function spread(points: { x: number; y: number }[], gap: number) {
  const out = points.map((p) => ({ ...p }));
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!, b = out[j]!;
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d >= gap) continue;
        const ux = d ? (b.x - a.x) / d : Math.cos(j), uy = d ? (b.y - a.y) / d : Math.sin(j);
        const push = (gap - d) / 2;
        a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      }
    }
  }
  const clamp = (v: number) => Math.min(SIZE - 14, Math.max(14, v));
  return out.map((p) => ({ x: clamp(p.x), y: clamp(p.y) }));
}

export function SpotChart({ locale, origin, points, landmarks, rings }: { locale: Locale; origin: Origin; points: MapPoint[]; landmarks: Landmark[]; rings: boolean }) {
  const t = getCopy(locale);
  const far = Math.max(120, ...points.map((p) => metersBetween(origin, p)));
  const scale = EDGE / far;
  const at = (p: { lat: number; lon: number }) => {
    const o = offset(origin, p);
    return { x: MID + o.x * scale, y: MID + o.y * scale };
  };
  const marks = spread(points.map(at), 28);
  const step = [1, 2, 5, 10, 15, 30, 60].find((s) => walkMinutes(far) / s <= 3) ?? 60;
  const ringRadius = (min: number) => ((min * RULES.walkMetersPerMinute) / RULES.walkDetour) * scale;
  const ringMins = rings ? [1, 2, 3].map((k) => k * step).filter((m) => ringRadius(m) <= MID - 4 && ringRadius(m) >= 26) : [];
  const stations = landmarks
    .map((m) => ({ m, ...at(m) }))
    .filter((s) => s.x > 20 && s.x < SIZE - 70 && s.y > 16 && s.y < SIZE - 12)
    .filter((s) => Math.hypot(s.x - MID, s.y - MID) > 30 && marks.every((k) => Math.hypot(s.x - k.x, s.y - k.y) > 30))
    .sort((a, b) => Math.hypot(a.x - MID, a.y - MID) - Math.hypot(b.x - MID, b.y - MID))
    .filter((s, i, all) => all.slice(0, i).every((o) => Math.abs(o.y - s.y) > 16 || Math.abs(o.x - s.x) > 110))
    .slice(0, 4);
  // 沒有走路時間圈也沒有車站可以對照時，光有幾個點看不出方位
  if (!rings && !stations.length) return null;
  return (
    <div className="spot-chart" data-testid="spot-chart">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={t.chart.label(points.length)}>
        {ringMins.map((m) => (
          <g key={m}>
            <circle cx={MID} cy={MID} r={ringRadius(m)} className="spot-chart__ring" />
            <text x={MID} y={MID + ringRadius(m) - 5} textAnchor="middle" className="spot-chart__label">{t.chart.ring(m)}</text>
          </g>
        ))}
        {stations.map((s) => (
          <g key={s.m.id}>
            <rect x={s.x - 3.5} y={s.y - 3.5} width={7} height={7} className="spot-chart__station" />
            <text x={s.x + 8} y={s.y + 4} className="spot-chart__label">{locale === "en" ? s.m.en : s.m.zh}</text>
          </g>
        ))}
        {rings ? (
          <g className="spot-chart__here">
            <path d={`M${MID - 7} ${MID}H${MID + 7}M${MID} ${MID - 7}V${MID + 7}`} />
            <text x={MID + 9} y={MID - 6} className="spot-chart__label">{t.chart.here}</text>
          </g>
        ) : null}
        {marks.map((k, i) => {
          // 合併的標記（例如「2、3」）比較寬
          const w = Math.max(24, String(points[i]!.n).length * 12 + 6);
          return (
          <g key={points[i]!.id}>
            <rect x={k.x - w / 2} y={k.y - 12} width={w} height={24} rx={points[i]!.room ? 3 : 12} className="spot-chart__pick" />
            <text x={k.x} y={k.y + 5} textAnchor="middle" className="spot-chart__num">{points[i]!.n}</text>
          </g>
          );
        })}
      </svg>
      <p className="hint">{rings ? t.chart.note : t.chart.noteDistrict}</p>
    </div>
  );
}
