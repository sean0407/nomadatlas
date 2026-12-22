// 使用者輸入的短文字。畫面一律當純文字顯示（React 會跳脫），這裡再擋掉網址、聯絡方式與隱形字元。
import { MAX_NICKNAME } from "./limits";

const INVISIBLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]/gu;
const LINK = /https?:|www\.|:\/\/|[\w-]+\.(?:com|net|org|io|tw|me|co|cc|app|dev|xyz|info|shop|link|ly|gl|to)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+/;
const PHONE = /(?:\d[\s\-().]*){8,}/;

/** 清理並檢查；不合格回傳 null */
export function shortText(x: unknown, max: number): string | null {
  if (typeof x !== "string" || x.length > max * 8) return null;
  const s = x.normalize("NFC").replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();
  const wide = s.normalize("NFKC"); // 全形字也要能認出網址與電話
  if (!s || [...s].length > max || LINK.test(wide) || EMAIL.test(wide) || PHONE.test(wide)) return null;
  return s;
}

/** 暱稱：文字、數字，中間可以有空格、底線、連字號或間隔號 */
export function nickname(x: unknown): { name: string; key: string } | null {
  const s = shortText(x, MAX_NICKNAME);
  if (!s || !/^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N} _\-・·]*[\p{L}\p{M}\p{N}])?$/u.test(s)) return null;
  return { name: s, key: s.normalize("NFKC").toLowerCase().replace(/[\s_\-・·]/g, "") };
}
