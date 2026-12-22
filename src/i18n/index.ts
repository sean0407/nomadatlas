import { en, type Copy } from "./en";
import type { Locale } from "./locales";
import { zhTw } from "./zh-tw";

const COPY: Record<Locale, Copy> = { en, "zh-tw": zhTw };

export function getCopy(locale: Locale): Copy {
  return COPY[locale];
}
export type { Copy };
