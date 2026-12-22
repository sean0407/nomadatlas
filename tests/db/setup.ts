// 資料庫測試用獨立的資料庫，每次整個重建。名稱必須以 _test 結尾，而且只接受本機，不會碰到正式資料。
import postgres from "postgres";
import { migrate } from "@/server/maintenance";
import type { Sql } from "@/server/store";
import { syncPlaces } from "@/server/sync";
import { preparePlaces } from "@/spots/places";
import { fakeFeature, fakeSpaces } from "../fixtures/spots";

export const TEST_DB_URL = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:5432/nomadatlas_test";
const url = new URL(TEST_DB_URL);
const name = url.pathname.slice(1);
if (!/^[a-z0-9_]+_test$/.test(name) || !["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("測試只能用本機、名稱以 _test 結尾的資料庫");

export async function recreateTestDb(): Promise<void> {
  const admin = postgres(new URL("/postgres", url).href, { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`drop database if exists ${name} with (force)`);
    await admin.unsafe(`create database ${name}`);
  } finally {
    await admin.end();
  }
}

/** 全新的測試資料庫，結構已經套用 */
export async function openTestDb({ empty = false } = {}): Promise<Sql> {
  await recreateTestDb();
  const sql = postgres(TEST_DB_URL, { max: 10, fetch_types: false, onnotice: () => {} }); // 和正式環境一樣關掉 fetch_types
  if (!empty) await migrate(sql);
  return sql;
}

export async function seedPlaces(sql: Sql, count: number): Promise<void> {
  await sql`truncate public.spots, public.spot_syncs, public.spot_introducers, public.spot_invites, public.spot_lists, public.feedback, public.daily_counts restart identity cascade`;
  const places = await preparePlaces(Array.from({ length: count }, (_, i) => fakeFeature(i + 1, `虛構咖啡 ${i + 1}`, i * 300, 0)), fakeSpaces([]));
  await syncPlaces(sql, { release: "2026-12-16.0", places: places.places });
}
