// 地圖上的標記。
export interface MapPoint {
  id: string;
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
    const same = by.get(p.id);
    // 又能坐又有會議室的地方，只要有一個選擇是去開會就畫成方形
    by.set(p.id, same ? { ...same, n: `${same.n}${comma}${p.n}`, room: same.room || p.room } : p);
  }
  return [...by.values()];
}
