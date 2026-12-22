import { expect, it } from "vitest";
import { sameTarget, targetOf } from "../../scripts/connection";

const url = "postgresql://fake%40user:not-a-real-password@db.example.test/nomadatlas?sslmode=require";
const want = { host: "db.example.test", port: 5432, database: "nomadatlas", user: "fake@user" };

it("連線目標不含密碼", () => {
  expect(targetOf(url)).toEqual(want);
});
it("主機、連接埠、資料庫、使用者有一項不同或沒有寫，就不是同一個資料庫", () => {
  expect(sameTarget({ ...want }, want)).toBe(true);
  for (const x of [{ host: "old.example.test" }, { port: 6543 }, { database: "nomadatlas_test" }, { user: "other" }, { database: undefined }]) expect(sameTarget({ ...want, ...x }, want)).toBe(false);
  expect(sameTarget(undefined, want)).toBe(false);
});
