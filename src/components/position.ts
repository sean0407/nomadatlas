"use client";
// 向瀏覽器要位置。只在使用者按下按鈕時呼叫；結果只放在記憶體，不寫進網址、localStorage 或 cookie。
export interface Position {
  lat: number;
  lon: number;
  accuracy: number;
}
/** 位置與拿到的時間 */
export interface Located {
  at: number;
  value: Position;
}
export type PositionResult = { ok: true; position: Position } | { ok: false; reason: "denied" | "failed" };

export function askPosition({ maximumAge = 60_000, timeout = 10_000 } = {}): Promise<PositionResult> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve({ ok: false, reason: "failed" });
    // 使用者一直沒回答授權視窗時，瀏覽器不會逾時，所以自己再加一道
    const guard = setTimeout(() => resolve({ ok: false, reason: "failed" }), timeout + 5_000);
    const done = (r: PositionResult) => {
      clearTimeout(guard);
      resolve(r);
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done({ ok: true, position: { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy } }),
      (e) => done({ ok: false, reason: e.code === e.PERMISSION_DENIED ? "denied" : "failed" }),
      { enableHighAccuracy: true, maximumAge, timeout },
    );
  });
}
