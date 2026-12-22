import { expect, it } from "vitest";
import { mergePoints } from "@/components/mapPoints";

it("同一個地點出現在好幾個選擇裡，合成一個標記；剛好在同一點的兩家店不合併", () => {
  const at = (n: number, id: string, room: boolean) => ({ n, id, lat: 25, lon: 121.5, room });
  expect(mergePoints([at(1, "a", false), at(2, "b", true), at(3, "b", true), at(3, "a", true), at(4, "c", false)], "、").map((p) => [p.n, p.id, p.room])).toEqual([["1、3", "a", true], ["2、3", "b", true], [4, "c", false]]);
});
