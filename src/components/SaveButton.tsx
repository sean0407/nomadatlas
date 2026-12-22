"use client";
import type { Locale } from "@/i18n/locales";
import { getCopy } from "@/i18n";
import { countUse } from "./count";
import { places, togglePlace } from "./saved";

export function SaveButton({ locale, id, name }: { locale: Locale; id: string; name: string }) {
  const t = getCopy(locale);
  const saved = places.use().some((p) => p.id === id);
  return (
    <button type="button" className="button button--primary" onClick={() => { togglePlace({ id, name }); if (!saved) countUse("save"); }} data-testid="save">
      {saved ? t.place.saved : t.place.save}
    </button>
  );
}
