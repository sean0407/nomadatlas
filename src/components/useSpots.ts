"use client";
// 地點資料在整個分頁共用一份：靜態的地點清單，加上大家回報的內容。
// 回報的內容讀不到或太慢時，先用地點清單推薦，畫面上會說明；晚到了再補上。
import { useEffect, useSyncExternalStore } from "react";
import { unpack, type Base, type LivePayload } from "@/spots/payload";
import type { SpotsData } from "@/spots/types";

export type SpotsState = { status: "loading" | "error"; data: null; live: false } | { status: "ready"; data: SpotsData; live: boolean };

const LOADING: SpotsState = { status: "loading", data: null, live: false };
/** 超過這個時間再打開推薦頁，就在背景更新 */
const MAX_AGE = 30_000;
/** 第一次載入最多等回報的內容多久 */
const PATIENCE = 2_500;

let state: SpotsState = LOADING;
let base: Base | null = null;
let live: LivePayload | null = null;
let loadedAt = 0;
let pending: Promise<void> | null = null;
/** 每次有寫入就加一；載入途中有寫入時，拿到的可能是舊資料 */
let writes = 0;
let fresh = false;
const listeners = new Set<() => void>();
const set = (s: SpotsState) => {
  state = s;
  listeners.forEach((l) => l());
};
const show = () => {
  if (base) set({ status: "ready", data: unpack(base, live), live: live !== null });
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

async function loadLive() {
  let before: number;
  try {
    do {
      before = writes;
      const wantFresh = fresh;
      live = await getJson<LivePayload>(wantFresh ? "/api/spots?fresh=1" : "/api/spots");
      loadedAt = before === writes ? Date.now() : 0;
      if (before === writes) fresh = false;
    } while (before !== writes); // 載入途中又有寫入：馬上再抓一次
    show();
  } catch {
    // 讀不到就沿用上一份；從來沒讀到過時，畫面會說明
  }
}

const load = () => (pending ??= fetchAll().finally(() => { pending = null; }));

async function fetchAll() {
  const reading = loadLive();
  try {
    base ??= await getJson<Base>("/data/base.json");
  } catch {
    if (state.status !== "ready") set({ status: "error", data: null, live: false });
    return;
  }
  if (state.status !== "ready") {
    await Promise.race([reading, new Promise((r) => setTimeout(r, PATIENCE))]);
    show();
  } else await reading;
}

/** 等清單載入完成；載入失敗回傳 null */
export async function loadedSpots(): Promise<SpotsData | null> {
  if (state.status !== "ready") await load();
  return state.status === "ready" ? state.data : null;
}

export function reloadSpots() {
  if (state.status === "error") set(LOADING);
  void load();
}

/** 下次打開清單時重新抓（剛剛有寫入） */
export function markSpotsStale() {
  loadedAt = 0;
  fresh = true;
  writes++;
}

export function useSpots(): SpotsState {
  useEffect(() => {
    if (Date.now() - loadedAt > MAX_AGE) void load();
  }, []);
  return useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state, () => LOADING);
}
