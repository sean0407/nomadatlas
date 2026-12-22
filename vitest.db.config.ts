import path from "node:path";
import { defineConfig } from "vitest/config";

// The database is rebuilt by each file, so files run one at a time.
export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: { include: ["tests/db/**/*.test.ts"], fileParallelism: false, testTimeout: 30_000, hookTimeout: 60_000 },
});
