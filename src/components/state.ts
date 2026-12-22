"use client";
// 瀏覽器端狀態：目前時間（每 30 秒更新）與網址的查詢字串。
import { useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

type Listener = () => void;

// ---------- 目前時間 ----------

let nowValue = typeof window !== "undefined" ? Date.now() : 0;
const nowListeners = new Set<Listener>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeNow(l: Listener) {
  nowListeners.add(l);
  timer ??= setInterval(() => {
    nowValue = Date.now();
    nowListeners.forEach((x) => x());
  }, 30_000);
  return () => {
    nowListeners.delete(l);
    if (!nowListeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** 目前時間（毫秒）。建置靜態頁時是 0，不把建置當下寫死進頁面 */
export function useNow(): number {
  return useSyncExternalStore(subscribeNow, () => nowValue, () => 0);
}

// ---------- 網址的查詢字串 ----------
// 自己保存一份，選項才會在按下的當下就變；Next 的導覽（例如按頁首的連結）再同步回來。

const searchListeners = new Set<Listener>();
let searchValue = typeof window !== "undefined" ? window.location.search : "";

function sync() {
  if (window.location.search === searchValue) return;
  searchValue = window.location.search;
  searchListeners.forEach((l) => l());
}
if (typeof window !== "undefined") window.addEventListener("popstate", sync);

/** 要放在 Suspense 裡（靜態頁在建置時不知道查詢字串） */
export function useSearch(): string {
  const fromRouter = useSearchParams();
  useEffect(sync, [fromRouter]);
  return useSyncExternalStore((l) => (searchListeners.add(l), () => searchListeners.delete(l)), () => searchValue, () => "");
}

const urlWith = (params: URLSearchParams) => {
  const qs = params.toString();
  return window.location.pathname + (qs ? `?${qs}` : "");
};

/** 更新網址的查詢字串（不重新載入頁面，不新增瀏覽紀錄） */
export function replaceSearch(params: URLSearchParams) {
  window.history.replaceState(null, "", urlWith(params));
  sync();
}

/** 同上，但新增一筆瀏覽紀錄（按上一頁可以回來） */
export function pushSearch(params: URLSearchParams) {
  window.history.pushState(null, "", urlWith(params));
  sync();
}
