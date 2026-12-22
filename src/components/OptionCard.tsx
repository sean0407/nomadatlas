"use client";
import Link from "next/link";
import type { Copy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { absoluteDate } from "@/lib/format";
import { QUESTIONS, RULES, type Question } from "@/spots/config";
import { minutesUntil, type Option } from "@/spots/decide";
import type { Operator } from "@/spots/places";
import { walkMinutes, type Pick } from "@/spots/rank";
import { reasonFor } from "@/spots/reason";
import type { SpotLite } from "@/spots/types";
import { FactMark, FactRow } from "./Fact";
import { PaidInfo, spotName } from "./Paid";
import type { MapPoint } from "./mapPoints";

const isRoom = (o: Option) => o.kind === "room" || o.kind === "meet";

export function optionPoints(o: Option, n: number): MapPoint[] {
  const at = (s: SpotLite, room: boolean): MapPoint => ({ id: s.id, n, lat: s.lat, lon: s.lon, room });
  return o.kind === "split" ? [at(o.pick.spot, false), at(o.room.spot, true)] : [at(o.pick.spot, isRoom(o))];
}

/** 有人在現場回報問題時的提醒 */
export function IssueNote({ t, locale, spot }: { t: Copy; locale: Locale; spot: Pick["spot"] | { issues: SpotLite["issues"] } }) {
  return spot.issues.map((i) => <p key={i.kind} className="notice notice--warn" data-testid="issue-note">{t.issue.warn(i.n, t.issue.note[i.kind], absoluteDate(i.last, locale))}</p>);
}

interface Shared {
  t: Copy;
  locale: Locale;
  inDistrict: boolean;
  operators: Record<string, Operator>;
}

export function OptionCard({ option: o, n, want, at, now, ...rest }: Shared & { option: Option; n: number; want: Question[]; at: string | null; now: number }) {
  const { t } = rest;
  const until = at ? minutesUntil(at, new Date(now)) : null;
  const when = new Date(now + (typeof until === "number" ? until : 0) * 60_000);
  const title = o.kind === "work" ? null : o.kind === "one" ? t.option.one : o.kind === "split" ? t.option.split : o.kind === "room" ? t.option.room : o.kind === "meet" ? t.option.meetRoom : t.option.calls;
  return (
    <li className="pick" data-testid="pick" data-kind={o.kind} data-spot={o.pick.spot.id}>
      <span className={isRoom(o) ? "pick__num pick__num--room" : "pick__num"} aria-hidden="true">{n}</span>
      <div className="pick__body">
        {title ? <h2 className="pick__what">{title}</h2> : null}
        {isRoom(o) ? <Room {...rest} pick={o.pick} when={when} why={roomWhy(t, o as Option & { kind: "room" | "meet" }, rest.inDistrict)} />
          : <Place {...rest} pick={o.pick} want={o.kind === "one" ? ["calls", ...want] : want} level={title ? 3 : 2} why={o.kind === "one" || o.kind === "calls" ? (o.pick.spot.facts.calls?.status === "confirmed" ? t.option.callsConfirmed : t.option.callsMentioned) : null} />}
        {o.kind === "split" ? (
          <div className="pick__then" data-testid="then">
            <p className="pick__step">{t.option.then}</p>
            <Room {...rest} pick={o.room} when={when} why={t.option.splitWhy} between={walkMinutes(o.between)} leave={o.leave} />
          </div>
        ) : null}
      </div>
    </li>
  );
}

function roomWhy(t: Copy, o: Option & { kind: "room" | "meet" }, inDistrict: boolean): string {
  if (o.rank === "nearest") return inDistrict ? t.option.roomDistrict : t.option.roomWhy;
  return o.rank === "other" ? t.option.roomOther : t.option.roomMore;
}

function Name({ locale, spot, level }: { locale: Locale; spot: SpotLite; level: 2 | 3 }) {
  const link = <Link prefetch={false} href={`/${locale}/place?id=${spot.id}`}>{spotName(spot, locale)}</Link>;
  return level === 2 ? <h2>{link}</h2> : <h3>{link}</h3>;
}

function Room({ t, locale, inDistrict, operators, pick, when, why, between, leave }: Shared & { pick: Pick; when: Date; why: string; between?: number; leave?: string | null }) {
  const { spot } = pick;
  const operator = operators[spot.paid!.operator]!;
  return (
    <>
      <Name locale={locale} spot={spot} level={3} />
      <p className="pick__meta">
        <span className="tag tag--paid" data-testid="cost">{t.paid.book}</span>
        {between !== undefined ? <span>{t.option.between(between)} <span className="tag tag--estimate">{t.results.estimate}</span></span>
          : inDistrict ? null : <span>{t.results.walk(pick.walkMinutes)} <span className="tag tag--estimate">{t.results.estimate}</span></span>}
      </p>
      {leave ? <p className="pick__leave" data-testid="leave">{t.option.leave(leave, RULES.meetingBufferMinutes)}</p> : null}
      <p data-testid="why">{why}</p>
      <IssueNote t={t} locale={locale} spot={spot} />
      <PaidInfo t={t} locale={locale} spot={spot} operator={operator} open={pick.open} when={when} />
    </>
  );
}

function Place({ t, locale, inDistrict, operators, pick, want, level, why }: Shared & { pick: Pick; want: Question[]; level: 2 | 3; why: string | null }) {
  const { spot, open } = pick;
  const r = reasonFor(spot, want, inDistrict);
  const reason = why ?? (r.kind === "all" ? t.results.why.all(r.n) : r.kind === "some" ? t.results.why.some(r.confirmed, r.n) : t.results.why[r.kind]);
  const known = (want.length ? want : QUESTIONS).filter((q) => spot.facts[q]);
  // 沒人確認的合成一行，不要同一句話重複好幾次
  const unknown = want.filter((q) => !spot.facts[q]).map((q) => t.topic[q]).join(locale === "en" ? ", " : "、");
  return (
    <>
      <Name locale={locale} spot={spot} level={level} />
      <p className="pick__meta">
        <span>{t.category[spot.category]}</span>
        {spot.paid ? <span className="tag tag--paid" data-testid="cost">{t.paid.book}</span> : spot.category === "coworking" ? null : <span className="tag" data-testid="cost">{t.paid.walkIn}</span>}
        {inDistrict ? null : <span>{t.results.walk(pick.walkMinutes)} <span className="tag tag--estimate">{t.results.estimate}</span></span>}
        {open.state === "open" ? <span>{pick.closesEarly ? t.results.closesEarly(open.close) : t.results.open(open.close)}</span> : null}
        {open.state === "closed" ? <span>{t.results.closed}</span> : null}
        {open.state !== "unknown" && spot.hoursFrom ? <span className="tag" data-testid="hours-from">{t.results.hoursFrom}</span> : null}
      </p>
      <p data-testid="why" data-kind={r.kind}>{reason}</p>
      <IssueNote t={t} locale={locale} spot={spot} />
      {known.length ? <dl className="sfacts sfacts--short">{known.map((q) => <FactRow key={q} locale={locale} question={q} fact={spot.facts[q]} />)}</dl> : null}
      {unknown ? <p className="pick__unknown" data-testid="unknown"><FactMark status="none" /><span>{t.results.unknown(unknown)}</span></p> : null}
      {spot.paid ? <PaidInfo t={t} locale={locale} spot={spot} operator={operators[spot.paid.operator]!} /> : null}
    </>
  );
}
