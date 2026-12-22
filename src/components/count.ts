"use client";
// 每日使用次數：只送出動作的名稱，沒有任何識別資訊。送不出去就算了，不影響使用。
export function countUse(name: string) {
  try {
    navigator.sendBeacon("/api/count", new Blob([JSON.stringify({ name })], { type: "application/json" }));
  } catch {
    // 瀏覽器不支援或被擋下
  }
}
