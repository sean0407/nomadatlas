import { expect, it } from "vitest";
import { mergePoints } from "@/components/mapPoints";

it("同一間會議室出現在兩個選擇裡，合成一個標記；座位和會議室分開", () => {
  const at = (n: number, lat: number, room: boolean) => ({ n, lat, lon: 121.5, room });
  expect(mergePoints([at(1, 25, false), at(2, 25.1, true), at(3, 25.1, true), at(3, 25, true)], "、").map((p) => [p.n, p.room])).toEqual([[1, false], ["2、3", true], [3, true]]);
});
