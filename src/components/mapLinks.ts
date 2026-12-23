import type { SpotLite } from "@/spots/types";

/** 走路過去：用座標，不會被同名的店帶走 */
export const directions = (s: SpotLite) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}&travelmode=walking`;

export function mapLinks(address: string | null, s: SpotLite) {
  const q = encodeURIComponent(address ? `${s.name} ${address}` : `${s.name} ${s.lat},${s.lon}`);
  return {
    google: `https://www.google.com/maps/search/?api=1&query=${q}`,
    apple: `https://maps.apple.com/?q=${encodeURIComponent(s.name)}&ll=${s.lat},${s.lon}`,
  };
}
