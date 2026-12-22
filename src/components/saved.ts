"use client";
// 「我的工作地點」與分享過的連結：只存在這個瀏覽器的 localStorage。
import { useSyncExternalStore } from "react";
import { isSpotId } from "@/spots/config";

export interface SavedPlace {
  id: string;
  name: string;
}
export interface SavedLink {
  slug: string;
  title: string;
  count: number;
}

const str = (x: unknown): x is string => typeof x === "string";
const isPlace = (x: unknown): x is SavedPlace => !!x && typeof x === "object" && isSpotId((x as SavedPlace).id) && str((x as SavedPlace).name);
const isLink = (x: unknown): x is SavedLink => !!x && typeof x === "object" && str((x as SavedLink).slug) && /^[\w-]{43}$/.test((x as SavedLink).slug) && str((x as SavedLink).title) && typeof (x as SavedLink).count === "number";

/** 瀏覽器不讓網站存資料（無痕、停用、空間滿了）：這次瀏覽先放記憶體，並在畫面上說明 */
const notStored = new Set<string>();
const everyone = new Set<() => void>();
export const isStored = () => notStored.size === 0;
export const useNotStored = () => useSyncExternalStore((l) => (everyone.add(l), () => everyone.delete(l)), () => !isStored(), () => false);

export function persisted<T>(key: string, valid: (x: unknown) => x is T) {
  const EMPTY: T[] = [];
  let value: T[] | null = null;
  const listeners = new Set<() => void>();
  /** 讀不到（不是「沒有資料」）時回傳 null */
  const read = (): T[] | null => {
    let text: string | null;
    try {
      text = localStorage.getItem(key);
    } catch {
      return null;
    }
    try {
      const x: unknown = JSON.parse(text ?? "[]");
      return Array.isArray(x) ? x.filter(valid) : EMPTY;
    } catch {
      return EMPTY; // 內容壞掉，當作沒有
    }
  };
  const current = () => (value ??= read() ?? EMPTY);
  const emit = () => listeners.forEach((l) => l());
  if (typeof window !== "undefined") {
    window.addEventListener("storage", (e) => {
      if (e.key === key || e.key === null) {
        value = read() ?? value;
        emit();
      }
    });
  }
  return {
    get: current,
    update(change: (now: T[]) => T[]) {
      // 先重讀，另一個分頁剛存的東西才不會被蓋掉；存不進去之後就只能相信記憶體裡的
      value = change((notStored.has(key) ? null : read()) ?? current());
      try {
        localStorage.setItem(key, JSON.stringify(value));
        notStored.delete(key);
      } catch {
        notStored.add(key);
      }
      emit();
      everyone.forEach((l) => l());
    },
    use: () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), current, () => EMPTY),
  };
}

export const places = persisted("nomadatlas:places", isPlace);
export const links = persisted("nomadatlas:place-links", isLink);

export function togglePlace(p: SavedPlace) {
  places.update((now) => (now.some((x) => x.id === p.id) ? now.filter((x) => x.id !== p.id) : [...now, p]));
}
