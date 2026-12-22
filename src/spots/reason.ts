// 推薦理由：只說資料能支持的話
import type { Question } from "./config";
import type { SpotLite } from "./types";

export type Reason =
  | { kind: "all"; n: number }
  | { kind: "some"; confirmed: number; n: number }
  | { kind: "mentioned" | "introduced" | "nearest" | "district" | "mismatch" };

export const confirmedNeeds = (s: SpotLite, want: readonly Question[]) => want.filter((q) => s.facts[q]?.status === "confirmed" && s.facts[q]?.answer === true).length;

export const hasConfirmed = (s: SpotLite) => Object.values(s.facts).some((f) => f?.status === "confirmed");

export function reasonFor(s: SpotLite, want: readonly Question[], inDistrict: boolean): Reason {
  const confirmed = confirmedNeeds(s, want);
  if (want.some((q) => s.facts[q]?.answer === false)) return { kind: "mismatch" };
  if (want.length && confirmed === want.length) return { kind: "all", n: want.length };
  if (confirmed) return { kind: "some", confirmed, n: want.length };
  if (want.some((q) => s.facts[q]?.status === "mentioned" && s.facts[q]?.answer)) return { kind: "mentioned" };
  if (s.introduced) return { kind: "introduced" };
  return { kind: inDistrict ? "district" : "nearest" };
}
