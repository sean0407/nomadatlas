/** 首頁點圖與結果上的特點說明。地點全部虛構。 */
import { describe, expect, it } from "vitest";
import { FRAME_H, FRAME_W, aroundStation, inDistrict, nearestStation, stationLabels, toFrame } from "@/spots/city";
import { contrasts } from "@/spots/contrast";
import type { Pick } from "@/spots/rank";
import { NO_LIVE, type Landmark, type SpotLite } from "@/spots/types";
import { away, HERE, spotId } from "../fixtures/spots";

const cafe = (n: number, north: number, east = 0, over: Partial<SpotLite> = {}): SpotLite => ({ ...NO_LIVE, id: spotId(n), name: `虛構 ${n}`, category: "cafe", district: "daan", ...away(north, east), paid: null, ...over });
const room = (n: number, north: number, seat = false): SpotLite => cafe(n, north, 0, { category: seat ? "coworking" : "room", paid: { operator: "happ", room: true, seat, hours: null } });
const pick = (spot: SpotLite, meters: number) => ({ spot, meters, walkMinutes: 1 }) as unknown as Pick;
const station = (id: string, north: number, east = 0): Landmark => ({ id, zh: `虛構${id}`, en: `Fictional ${id}`, ...away(north, east) }) as Landmark;

describe("點圖", () => {
  it("座標落在圖裡，北邊在上、東邊在右", () => {
    const [x, y] = toFrame(HERE);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(FRAME_W);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(FRAME_H);
    expect(toFrame(away(1000, 0))[1]).toBeLessThan(y);
    expect(toFrame(away(0, 1000))[0]).toBeGreaterThan(x);
  });
  it("車站附近：估算走路 10 分鐘內；純會議室不算可以坐的地方，有座位的兩邊都算", () => {
    const spots = [cafe(1, 600), cafe(2, 640), room(3, 100), room(4, 200, true)];
    const a = aroundStation(spots, HERE);
    expect(a.seats.map((s) => s.name)).toEqual(["虛構 1", "虛構 4"]);
    expect(a.rooms.map((s) => s.name)).toEqual(["虛構 3", "虛構 4"]);
    expect(inDistrict([...spots, cafe(5, 0, 0, { district: "xinyi" })], "daan").seats).toHaveLength(3);
  });
  it("點到的地方找最近的車站；沒有車站時是空的", () => {
    const all = [station("a", 0), station("b", 2000)];
    const [x, y] = toFrame(away(1500, 100));
    expect(nearestStation(all, x, y)?.id).toBe("b");
    expect(nearestStation([], x, y)).toBeNull();
  });
  it("站名疊在一起時，附近地點多的先放；手機放不下的標成只在電腦顯示", () => {
    const all = [station("a", 0), station("b", 0, 400), station("c", 5000)];
    const labels = stationLabels(all, [cafe(1, 0, 900), cafe(2, 0, 950)], (m) => m.zh);
    const of = (id: string) => labels.find((l) => l.station.id === id);
    expect(of("b")).toMatchObject({ wide: false });
    expect(of("a")?.wide ?? true).toBe(true);
    expect(of("c")).toMatchObject({ wide: false });
  });
  it("名稱太長、左右都放不下時，手機不寫（才不會被畫面切掉）", () => {
    const [label] = stationLabels([station("a", 0)], [], () => "Fictional Long Memorial Hall Station");
    expect(label).toMatchObject({ wide: true });
  });
});

describe("三個選擇各自的特點", () => {
  it("最近的、旁邊有會議室的、客滿時有備案的；說不出特點就不寫", () => {
    const [a, b, c, d] = [cafe(1, 50), cafe(2, 300), cafe(3, -500), cafe(4, -3000)];
    const all = [a, b, c, d, room(9, 400), cafe(5, -520), cafe(6, -600)];
    const m = contrasts([pick(b, 300), pick(a, 50), pick(c, 500), pick(d, 3000)], all, 50, null);
    expect(m.get(a.id)).toEqual({ kind: "closest" });
    expect(m.get(b.id)).toMatchObject({ kind: "room", minutes: 2 });
    expect(m.get(c.id)).toEqual({ kind: "backup", n: 2 });
    expect(m.has(d.id)).toBe(false);
    expect(contrasts([], all, 50, null).size).toBe(0);
  });
  it("這一批沒有全部候選裡最近的，就不說「離你最近」", () => {
    expect([...contrasts([pick(cafe(1, 900), 900)], [cafe(1, 900)], 50, null).values()]).toEqual([]);
  });
  it("打烊或被回報問題的，不算客滿時的備案", () => {
    const shut = cafe(2, 510, 0, { hours: { weekday: "closed", weekend: "closed" } });
    const gone = cafe(3, 520, 0, { issues: [{ kind: "closed", n: 1, last: "2026-12-22T00:00:00Z" }] as SpotLite["issues"] });
    const run = (...near: SpotLite[]) => contrasts([pick(cafe(1, 500), 500)], [cafe(1, 500), ...near], 50, new Date("2026-12-22T04:00:00Z")).get(spotId(1));
    expect(run(shut, gone)).toBeUndefined();
    expect(run(shut, gone, cafe(4, 530))).toEqual({ kind: "backup", n: 1 });
  });
});
