// 現場判斷：座標只在這個函式裡用一次，只留下「是或否」。
import { haversineKm } from "@/lib/geo";
import { RULES } from "./config";

export interface ReportedPosition {
  lat: number;
  lon: number;
  accuracy: number;
}

/** 驗證外部輸入；沒有提供回傳 null，格式不對回傳 undefined */
export function parsePosition(x: unknown): ReportedPosition | null | undefined {
  if (x === null || x === undefined) return null;
  if (typeof x !== "object") return undefined;
  const { lat, lon, accuracy } = x as Record<string, unknown>;
  const ok = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
  return ok(lat, -90, 90) && ok(lon, -180, 180) && ok(accuracy, 0, 1e7) ? { lat, lon, accuracy } : undefined;
}

export function isOnSite(spot: { lat: number; lon: number }, p: ReportedPosition | null): boolean {
  if (!p || p.accuracy > RULES.maxAccuracyMeters) return false;
  return haversineKm(spot.lat, spot.lon, p.lat, p.lon) * 1000 <= RULES.onSiteMeters;
}
