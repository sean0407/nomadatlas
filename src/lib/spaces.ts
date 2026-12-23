// 付費空間的人工清單，只在建置靜態頁時讀。測試用虛構資料時指定其他檔案（和 scripts/build-assets.ts 相同）。
import { readFileSync } from "node:fs";
import type { SpacesFile } from "@/spots/places";

export const readSpaces = () => JSON.parse(readFileSync(process.env.SPACES_FILE ?? "data/spaces.json", "utf8")) as SpacesFile;
