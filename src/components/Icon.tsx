// 全站的圖示：24×24、線寬一致。只是輔助，旁邊一定有文字或 aria-label。
const PATHS = {
  outlets: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  wifi: "M3 9.5a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 16.5a3 3 0 0 1 4 0M12 20h.01",
  quiet: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5",
  calls: "M3 7h12v10H3zM15 11l6-3.5v9L15 13",
  long_stay: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17M12 7.5V12l3 2",
  locate: "M12 2v4M12 18v4M2 12h4M18 12h4M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11",
  go: "M12 3l8 18-8-4-8 4z",
  save: "M6 3.5h12V21l-6-4.5L6 21z",
  more: "M6 9.5l6 6 6-6",
  out: "M8 5h11v11M19 5L5 19",
  find: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5L21 21",
  report: "M4 12.5l5 5L20 6.5",
  close: "M6 6l12 12M18 6L6 18",
  share: "M12 15V3.5M7.5 8L12 3.5 16.5 8M5 13v7.5h14V13",
  swap: "M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** 全站共用的圖例：圓點是可以坐的地方，方塊是會議室，虛線是走路 */
export function Shape({ kind }: { kind: "work" | "mix" | "meet" }) {
  return (
    <span className="shape" aria-hidden="true">
      {kind === "meet" ? null : <i className="dot" />}
      {kind === "mix" ? <i className="walk" /> : null}
      {kind === "work" ? null : <i className="square" />}
    </span>
  );
}

/** 品牌圖示：等高線 */
export function Mark() {
  return (
    <svg className="brand__mark" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="6.5" fill="none" stroke="var(--depth)" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="2.5" fill="var(--depth)" />
    </svg>
  );
}
