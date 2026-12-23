"use client";
import type { Locale } from "@/i18n/locales";
import { getCopy } from "@/i18n";
import { countUse } from "./count";
import { Icon } from "./Icon";
import { places, togglePlace, useNotStored } from "./saved";

export function SaveButton({ locale, id, name, compact = false }: { locale: Locale; id: string; name: string; compact?: boolean }) {
  const t = getCopy(locale);
  const saved = places.use().some((p) => p.id === id);
  const unsaved = useNotStored();
  return (
    <>
    <button type="button" className={compact ? "button button--icon save" : "button save"} aria-pressed={saved} aria-label={compact ? t.place.saveOf(name) : undefined} onClick={() => { togglePlace({ id, name }); if (!saved) countUse("save"); }} data-testid="save">
      <Icon name="save" size={18} />{compact ? null : saved ? t.place.saved : t.place.save}
    </button>
    {saved && unsaved ? <span className="hint" role="status" data-testid="save-not-stored"> {t.place.savedNotStored}</span> : null}
    </>
  );
}
