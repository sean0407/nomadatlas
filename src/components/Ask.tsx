"use client";
// 要什麼：三種需求、時間軸、條件。首頁與結果頁共用，改了馬上生效。
import { useRef } from "react";
import type { Copy } from "@/i18n";
import { MODES, QUESTIONS, STAYS, type Mode, type Question, type Stay } from "@/spots/config";
import { minutesUntil } from "@/spots/decide";
import { taipeiNow } from "@/spots/hours";
import { Icon, Shape } from "./Icon";

export type Change = (key: "mode" | "at" | "stay" | "needs", value: string) => void;

export function ModeTabs({ t, mode, onChange }: { t: Copy; mode: Mode; onChange: Change }) {
  return (
    <fieldset className="modes">
      <legend className="visually-hidden">{t.form.mode}</legend>
      {MODES.map((m) => (
        <label key={m} className="mode">
          <input type="radio" name="mode" value={m} checked={mode === m} onChange={() => onChange("mode", m === "work" ? "" : m)} data-testid={`mode-${m}`} />
          <span><Shape kind={m} />{t.form.modes[m]}</span>
        </label>
      ))}
    </fieldset>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const clock = (min: number) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
/** 時間軸最多拉到幾分鐘以後、一格幾分鐘 */
const LONGEST = 600;
const STEP = 15;

/** 時間軸：工作時拉「待多久」，要開會時拉「幾點開會」。visit 變了就重建時間欄位（按上一頁時換回舊的時間） */
export function TimeRail({ t, mode, now, at, stay, visit, onChange }: { t: Copy; mode: Mode; now: number; at: string | null; stay: Stay; visit: number; onChange: Change }) {
  const exact = useRef<HTMLInputElement>(null);
  const min = now ? taipeiNow(new Date(now)).min : null;
  if (mode === "work") {
    const i = STAYS.indexOf(stay);
    return (
      <div className="rail">
        <label htmlFor="stay" className="rail__label">{t.form.stay}</label>
        <input id="stay" type="range" min={0} max={STAYS.length - 1} step={1} value={i} style={{ "--fill": i / (STAYS.length - 1) } as React.CSSProperties}
          aria-valuetext={t.form.stays[stay]} onChange={(e) => onChange("stay", String(STAYS[Number(e.target.value)]))} data-testid="stay" />
        <output htmlFor="stay" className="rail__value"><strong>{t.form.stays[stay]}</strong>{min === null ? null : <span>{t.form.until(clock(min + stay))}</span>}</output>
      </div>
    );
  }
  const until = at && now ? minutesUntil(at, new Date(now)) : null;
  // 從下一個整刻開始拉
  const base = min === null ? 0 : Math.ceil((min + 1) / STEP) * STEP;
  const value = typeof until === "number" && min !== null ? Math.min(LONGEST, Math.max(0, min + until - base)) : null;
  return (
    <div className="rail rail--meet" data-set={value !== null}>
      <label htmlFor="at" className="rail__label">{t.form.at}</label>
      <input type="range" min={value === null ? -STEP : 0} max={LONGEST} step={STEP} value={value ?? -STEP} disabled={min === null} aria-label={t.form.atSlide} aria-valuetext={at ?? t.form.atAny}
        style={{ "--fill": (value ?? 0) / LONGEST } as React.CSSProperties} onChange={(e) => {
          if (Number(e.target.value) < 0) return;
          // 還沒選時多一格，按到最左邊也算選了；時間欄位不受控制（打字打到一半不會被重設），所以拖拉時自己補上
          const next = clock(base + Number(e.target.value));
          if (exact.current) exact.current.value = next;
          onChange("at", next);
        }} data-testid="at-rail" />
      <span className="rail__value">
        <input key={visit} ref={exact} id="at" type="time" className="input" defaultValue={at ?? ""} onChange={(e) => onChange("at", e.target.value)} data-testid="at" />
      </span>
    </div>
  );
}

export function NeedToggles({ t, mode, needs, onChange }: { t: Copy; mode: Mode; /** 全部選過的，包含這個模式不顯示的 */ needs: Question[]; onChange: Change }) {
  const shown = mode === "mix" ? QUESTIONS.filter((q) => q !== "calls") : QUESTIONS;
  return (
    <fieldset className="needs">
      <legend className="visually-hidden">{t.form.needs}</legend>
      {shown.map((q) => (
        <label key={q} className="need">
          <input type="checkbox" value={q} checked={needs.includes(q)} data-testid={`need-${q}`}
            onChange={(e) => onChange("needs", QUESTIONS.filter((x) => (x === q ? e.target.checked : needs.includes(x))).join(","))} />
          <span><Icon name={q} />{t.needs[q]}</span>
        </label>
      ))}
    </fieldset>
  );
}
