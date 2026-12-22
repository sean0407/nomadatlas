// 地圖上的標記。
export interface MapPoint {
  /** 對應清單裡的第幾個選擇；地點頁只有一個點，不標號 */
  n: number | string;
  lat: number;
  lon: number;
  room: boolean;
}

/** 同一個地點出現在好幾個選擇裡時，合成一個標記（例如「2、3」），不然只看得到最上面那個 */
export function mergePoints(points: readonly MapPoint[], comma: string): MapPoint[] {
  const by = new Map<string, MapPoint>();
  for (const p of points) {
    const key = `${p.lat},${p.lon},${p.room}`;
    const same = by.get(key);
    by.set(key, same ? { ...same, n: `${same.n}${comma}${p.n}` } : p);
  }
  return [...by.values()];
}
