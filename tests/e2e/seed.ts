/**
 * 端對端測試的資料：產生虛構的地點清單檔（給建置用），並重建測試資料庫、放入虛構的回報。
 *   npx tsx tests/e2e/seed.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import postgres from "postgres";
import { createInvite, findIntroducer, introduce, join, thank } from "@/server/introducers";
import { migrate } from "@/server/maintenance";
import { syncPlaces } from "@/server/sync";
import { newToken } from "@/server/tokens";
import { preparePlaces } from "@/spots/places";
import { nickname } from "@/spots/text";
import { recreateTestDb } from "../db/setup";
import { fakeFeature, fakeSpace, fakeSpaces, fakeStation, spotId } from "../fixtures/spots";
import { DB_URL, LONG_NAME, poolOffset, S } from "./data";

const OUT = "tests/.generated";

async function main() {
  const at = (id: number, name: string, north: number, east: number) => fakeFeature(id, name, north, east);
  const spaces = fakeSpaces([
    fakeSpace(S.room, "happ", "虛構小屋 大安館", "Fictional Huts Daan"),
    fakeSpace(S.roomSeat, "justco", "虛構共享空間 復興館", "Fictional Cowork Fuxing", { seat: true }),
    fakeSpace(S.roomLong, "justco", LONG_NAME, LONG_NAME, { district: "zhongzheng", hours: { weekday: { open: "00:00", close: "23:59" }, weekend: { open: "00:00", close: "23:59" } } }),
  ]);
  const features = [
    at(S.confirmed, "虛構確認咖啡", 300, 60), at(S.mentioned, "虛構提到咖啡", -240, 120), at(S.stale, "虛構過期咖啡", 60, -250),
    at(S.conflict, "虛構矛盾咖啡", -90, -330), at(S.none, "虛構安靜咖啡", 20, 40), at(S.callable, "虛構視訊咖啡", 500, 500),
    at(S.room, "會議室", 200, 150), at(S.roomSeat, "共享空間", 700, 100), at(S.roomLong, "會議室", -2650, -2300),
    // 每個測試用自己的地點，平行執行時不會互相影響
    ...Array.from({ length: 80 }, (_, i) => fakeFeature(S.pool + i, `虛構備用咖啡 ${i + 1}`, poolOffset(i).north, poolOffset(i).east, {
      addresses: [{ freeform: `中山區虛構路 ${i + 1} 號`, locality: "台北市", postcode: "104", country: "TW" }],
    })),
    // 版面測試：很長的名稱與地址，放在另一個行政區
    ...Array.from({ length: 12 }, (_, i) =>
      fakeFeature(S.long + i, `${LONG_NAME} ${i + 1}`, -2600 - i * 130, -2400 + (i % 4) * 190, {
        addresses: [{ freeform: `中正區虛構超長路名大道三段 ${i + 100} 巷 ${i + 20} 弄 ${i + 3} 之 ${i + 1} 號 B${i + 1} 樓（請由側門電梯上樓後右轉）`, locality: "台北市", postcode: "100", country: "TW" }],
      })),
    fakeStation(900, "捷運忠孝復興站", 10, 10), fakeStation(901, "忠孝復興捷運站", 0, 0),
    fakeStation(902, "捷運古亭站", -2700, -2200), fakeStation(903, "古亭捷運站", -2710, -2210),
  ];
  const { missing, ...prepared } = await preparePlaces(features, spaces);
  if (missing.length) throw new Error(`測試資料少了：${missing.join()}`);
  const file = { release: "2026-12-16.0", downloadedAt: "2026-12-22", ...prepared };
  mkdirSync(OUT, { recursive: true });
  writeFileSync(`${OUT}/places.json`, JSON.stringify(file));
  writeFileSync(`${OUT}/spaces.json`, JSON.stringify(spaces));

  await recreateTestDb();
  const sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
  await migrate(sql);
  await syncPlaces(sql, file);

  const day = 86_400_000;
  const report = (spot: number, question: string, answer: boolean, onSite: boolean, device: string, daysAgo: number) =>
    sql`insert into public.spot_reports (spot_id, question, answer, on_site, device_key, reported_at)
        values (${spotId(spot)}, ${question}, ${answer}, ${onSite}, ${device}, ${new Date(Date.now() - daysAgo * day)})`;
  await report(S.confirmed, "outlets", true, true, "fake-a", 2);
  await report(S.confirmed, "outlets", true, true, "fake-b", 5);
  await report(S.confirmed, "wifi", true, true, "fake-a", 2);
  await report(S.mentioned, "outlets", true, false, "fake-a", 3);
  await report(S.stale, "outlets", true, true, "fake-a", 100);
  await report(S.conflict, "outlets", true, true, "fake-a", 3);
  await report(S.conflict, "outlets", true, true, "fake-b", 3);
  await report(S.conflict, "outlets", false, true, "fake-c", 3);
  await report(S.callable, "calls", true, true, "fake-a", 1);
  // 版面測試：很長的地點也有「可以視訊」與問題回報
  await report(S.long + 3, "calls", true, true, "fake-a", 1);
  for (const d of ["fake-a", "fake-b"]) {
    await sql`insert into public.spot_issues (spot_id, kind, on_site, device_key, reported_at) values (${spotId(S.long)}, 'closed', true, ${d}, ${new Date(Date.now() + day)})`;
  }

  // 版面測試用：很長的暱稱、滿 60 字的留言、每一題都有回答、好幾則介紹
  const tip = "二樓最裡面靠牆那一排都有插座但是椅子偏硬建議自己帶坐墊而且下午三點以後會有附近的學生來所以想安靜的話請盡量早上九點前到店裡";
  for (let i = 0; i < 6; i++) {
    const { code } = await createInvite(sql, 14, new Date());
    const joined = await join(sql, { code, nickname: nickname(`虛構介紹者超級長暱稱測試第${i + 1}號就是滿字`.slice(0, 20))!, now: new Date() });
    if (typeof joined === "string") throw new Error(joined);
    const who = (await findIntroducer(sql, joined.token))!;
    for (const n of [S.long, S.long + 1, S.long + 2].slice(0, i < 2 ? 3 : 1)) {
      await introduce(sql, {
        spotId: spotId(n), introducerId: who.id, device: newToken(), tip: tip.slice(0, 60), onSite: i % 2 === 0, now: new Date(Date.now() - i * day),
        answers: [["outlets", i % 3 !== 0], ["wifi", true], ["quiet", i % 2 === 0], ["calls", false], ["long_stay", true]],
        hours: { weekday: { open: "07:30", close: "23:30" }, weekend: { open: "10:00", close: "02:00" } },
      });
    }
  }
  const [first] = await sql<{ id: string }[]>`select id from public.spot_introductions order by id limit 1`;
  for (let i = 0; i < 23; i++) await thank(sql, Number(first!.id), { device: newToken(), introducerId: null });
  await sql.end();
  console.log("測試資料已準備好");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
