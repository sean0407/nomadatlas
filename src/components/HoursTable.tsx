import type { Copy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { absoluteDate } from "@/lib/format";
import type { DaySpec, Hours } from "@/spots/hours";
import type { Live } from "@/spots/types";

type From = { from: NonNullable<Live["hoursFrom"]>; official?: undefined } | { from?: undefined; official: string };

// Always say who provided the hours and when: an introducer (from), or the operator's site (official = date checked).
export function HoursTable({ t, locale, hours, from, official }: { t: Copy; locale: Locale; hours: Hours } & From) {
  const text = (d: DaySpec) => (d === null ? t.place.hoursNotSure : d === "closed" ? t.place.closedDay : `${d.open}–${d.close}`);
  return (
    <>
      <dl className="hours" data-testid="hours">
        <div><dt>{t.place.weekday}</dt><dd>{text(hours.weekday)}</dd></div>
        <div><dt>{t.place.weekend}</dt><dd>{text(hours.weekend)}</dd></div>
      </dl>
      <p className="hint" data-testid="hours-source">{from ? (from.onSite ? t.place.hoursOnSite : t.place.hoursOffSite)(absoluteDate(from.at, locale)) : t.place.hoursOfficial(absoluteDate(official, locale))}</p>
    </>
  );
}
