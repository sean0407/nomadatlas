"use client";
import type { Copy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { absoluteDate } from "@/lib/format";
import { dayOf, type OpenState } from "@/spots/hours";
import type { Operator } from "@/spots/places";
import type { SpotLite } from "@/spots/types";
import { countUse } from "./count";
import { Icon } from "./Icon";

export const spotName = (s: SpotLite, locale: Locale) => (locale === "en" ? s.nameEn ?? s.name : s.name);

/** 付費空間：租用規則、官網連結與查證日期。不寫價格，也不寫還有沒有空位 */
export function PaidInfo({ t, locale, spot, operator, open, when }: { t: Copy; locale: Locale; spot: SpotLite; operator: Operator; open?: OpenState; when?: Date }) {
  const paid = spot.paid!;
  const name = locale === "en" ? operator.en : operator.zh;
  const day = when ? dayOf(paid.hours, when) : null;
  const facts = [
    paid.room && operator.minMinutes && operator.stepMinutes ? t.paid.min(operator.minMinutes, operator.stepMinutes) : null,
    paid.room && paid.seat ? t.paid.seat : paid.seat ? t.paid.seatOnly : null,
    open?.state === "closed" ? t.paid.notNow : day && day !== "closed" ? t.paid.bookable(`${day.open}–${day.close}`) : null,
  ].filter((x) => x !== null);
  return (
    <div className="paid" data-testid="paid" data-operator={paid.operator}>
      {facts.length ? <ul className="paid__facts">{facts.map((x) => <li key={x}>{x}</li>)}</ul> : null}
      <a className="button button--primary" href={operator.url} target="_blank" rel="noopener noreferrer" onClick={() => countUse(`book_${paid.operator}`)} data-testid="book">
        {operator.how === "online" ? t.paid.goBook(name) : t.paid.contact(name)}<Icon name="out" size={16} />
      </a>
      <p className="hint">{t.paid.checked(absoluteDate(operator.checked, locale))}</p>
    </div>
  );
}
