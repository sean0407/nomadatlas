// 出發點：目前位置、捷運站或行政區。網址只記「me」，不記座標。
import { DISTRICTS, RULES, type DistrictId } from "./config";
import type { Origin } from "./rank";
import type { Landmark, SpotLite, SpotsData } from "./types";
import { haversineKm } from "@/lib/geo";

export type Near =
  | { kind: "me"; origin: Origin }
  | { kind: "station"; origin: Origin; station: Landmark }
  | { kind: "district"; origin: Origin; district: DistrictId };

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;

export function resolveNear(near: string | null, data: SpotsData, here: Origin | null): Near | null {
  if (!near) return null;
  if (near === "me") return here ? { kind: "me", origin: here } : null;
  const station = data.landmarks.find((m) => m.id === near);
  if (station) return { kind: "station", station, origin: { lat: station.lat, lon: station.lon } };
  const district = DISTRICTS.find((d) => d.id === near)?.id;
  if (!district) return null;
  const inside = data.spots.filter((s) => s.district === district);
  return { kind: "district", district, origin: { lat: median(inside.map((s) => s.lat)), lon: median(inside.map((s) => s.lon)) } };
}

export function candidates(near: Near, data: SpotsData): SpotLite[] {
  return near.kind === "district" ? data.spots.filter((s) => s.district === near.district) : data.spots;
}

/** 離任何地點都很遠：不在目前涵蓋的城市 */
export function isOutside(o: Origin, data: SpotsData): boolean {
  const max = RULES.searchRadii.at(-1)! / 1000;
  return !data.spots.some((s) => haversineKm(o.lat, o.lon, s.lat, s.lon) <= max);
}
