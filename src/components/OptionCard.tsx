"use client";
// 一個選擇：收起時只留比較用的重點，展開才有條件、租用規則與動作。
import Link from "next/link";
import type { Near } from "@/spots/origin";
import type { Copy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { absoluteDate } from "@/lib/format";
import type { Question } from "@/spots/config";
import type { Contrast } from "@/spots/contrast";
import { minutesUntil, type Option } from "@/spots/decide";
import { taipeiNow } from "@/spots/hours";
import type { Operator } from "@/spots/places";
import { walkMinutes, type Pick } from "@/spots/rank";
import { reasonFor } from "@/spots/reason";
import type { SpotLite } from "@/spots/types";
import { FactGrid, FactIcons } from "./Fact";
import { Icon, Shape } from "./Icon";
import { directions } from "./mapLinks";
import type { MapPoint } from "./mapPoints";
import { PaidInfo, spotName } from "./Paid";
import { SaveButton } from "./SaveButton";

const isRoom = (o: Option) => o.kind === "room" || o.kind === "meet";
export const optionKey = (o: Option) => `${o.kind}-${o.pick.spot.id}`;

export function optionPoints(o: Option, n: number): MapPoint[] {
  const at = (s: SpotLite, room: boolean): MapPoint => ({ id: s.id, n, lat: s.lat, lon: s.lon, room });
  return o.kind === "split" ? [at(o.pick.spot, false), at(o.room.spot, true)] : [at(o.pick.spot, isRoom(o))];
}

/** 有人在現場回報問題時的提醒 */
export function IssueNote({ t, locale, spot }: { t: Copy; locale: Locale; spot: Pick["spot"] | { issues: SpotLite["issues"] } }) {
  return spot.issues.map((i) => <p key={i.kind} className="notice notice--warn" data-testid="issue-note">{t.issue.warn(i.n, t.issue.note[i.kind], absoluteDate(i.last, locale))}</p>);
}

interface Props {
  t: Copy;
  locale: Locale;
  option: Option;
  n: number;
  want: Question[];
  from: Near["kind"];
  operators: Record<string, Operator>;
  at: string | null;
  now: number;
  special: Contrast | undefined;
  open: boolean;
  onToggle: () => void;
  onHover: (on: boolean) => void;
}

export function OptionCard({ t, locale, option: o, n, want, from, operators, at, now, special, open, onToggle, onHover }: Props) {
  const { spot } = o.pick;
  const room = isRoom(o);
  const until = at ? minutesUntil(at, new Date(now)) : null;
  const when = new Date(now + (typeof until === "number" ? until : 0) * 60_000);
  const title = o.kind === "work" ? null : o.kind === "one" ? t.option.one : o.kind === "split" ? t.option.split : o.kind === "room" ? t.option.room : o.kind === "meet" ? t.option.meetRoom : t.option.calls;
  const shape = o.kind === "split" ? "mix" : room ? "meet" : "work";
  const names = o.kind === "split" ? [spot, o.room.spot] : [spot];
  const asked: Question[] = o.kind === "one" ? ["calls", ...want] : o.kind === "calls" ? ["calls"] : want;
  const id = `pick-${optionKey(o)}`;
  return (
    <li className="pick" data-testid="pick" data-kind={o.kind} data-spot={spot.id} data-open={open} onPointerEnter={(e) => { if (e.pointerType === "mouse") onHover(true); }} onPointerLeave={() => onHover(false)}>
      <div className="pick__head">
        <span className={room ? "pick__num pick__num--room" : "pick__num"} aria-hidden="true">{n}</span>
        <div className="pick__text">
          <h2><button type="button" id={id} className="pick__toggle" aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>{title ?? spotName(spot, locale)}</button></h2>
          {title ? <p className="pick__names"><Shape kind={shape} /><span>{names.map((s) => spotName(s, locale)).join(" → ")}</span></p> : null}
          <p className="pick__meta">
            {from === "district" ? null : <span className="pick__walk">{t.results.walk(o.pick.walkMinutes)}</span>}
            {o.kind === "work" ? <span>{t.category[spot.category]}</span> : null}
            {o.kind === "split" ? <span className="tag tag--paid" data-testid="cost">{spot.paid ? t.paid.book : t.paid.partly}</span> : room || spot.paid ? <span className="tag tag--paid" data-testid="cost">{t.paid.book}</span> : o.kind === "work" ? null : <span className="tag" data-testid="cost">{t.paid.walkIn}</span>}
            {room ? null : <Hours t={t} pick={o.pick} />}
          </p>
          <p className="pick__why" data-testid="why">{whyText(t, o, want, from, special)}</p>
          {open || room ? null : <FactIcons locale={locale} facts={spot.facts} />}
        </div>
        <Icon name="more" />
      </div>
      <IssueNote t={t} locale={locale} spot={spot} />
      {o.kind === "split" && !open ? <IssueNote t={t} locale={locale} spot={o.room.spot} /> : null}
      {open ? (
        <div className="pick__body" id={`${id}-body`}>
          {o.kind === "split" ? <Route t={t} now={now} at={at} leave={o.leave} walk={walkMinutes(o.between)} /> : null}
          {o.kind === "split" ? <h3 className="pick__stop"><Shape kind="work" /><SpotLink locale={locale} spot={spot} /> {spot.paid ? null : <span className="tag">{t.paid.walkIn}</span>}</h3> : null}
          {room ? null : <FactGrid locale={locale} facts={spot.facts} want={asked} />}
          {!room && o.pick.open.state === "unknown" ? <p className="hint" data-testid="hours-unknown">{t.results.hoursUnknown}</p> : null}
          {spot.paid ? <PaidInfo t={t} locale={locale} spot={spot} operator={operators[spot.paid.operator]!} open={room ? o.pick.open : undefined} when={room ? when : undefined} /> : null}
          <Actions t={t} locale={locale} spot={spot} main={!spot.paid && o.kind !== "split"} />
          {o.kind === "split" ? (
            <div className="pick__then" data-testid="then">
              <h3 className="pick__stop"><Shape kind="meet" /><SpotLink locale={locale} spot={o.room.spot} /> <span className="tag tag--paid" data-testid="cost">{t.paid.book}</span></h3>
              <IssueNote t={t} locale={locale} spot={o.room.spot} />
              <PaidInfo t={t} locale={locale} spot={o.room.spot} operator={operators[o.room.spot.paid!.operator]!} open={o.room.open} when={when} />
              <Actions t={t} locale={locale} spot={o.room.spot} main={false} />
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function whyText(t: Copy, o: Option, want: Question[], from: Near["kind"], special: Contrast | undefined): string {
  if (o.kind === "room" || o.kind === "meet") return o.rank === "nearest" ? t.option.nearestRoom[from] : o.rank === "other" ? t.option.roomOther : t.option.roomMore;
  if (o.kind === "one" || o.kind === "calls") return o.pick.spot.facts.calls?.status === "confirmed" ? t.option.callsConfirmed : t.option.callsMentioned;
  if (o.kind === "split") return t.option.between(walkMinutes(o.between));
  const r = reasonFor(o.pick.spot, want, from === "district");
  if (r.kind === "all") return t.results.why.all(r.n);
  if (r.kind === "some") return t.results.why.some(r.confirmed, r.n);
  if ((r.kind === "nearest" || r.kind === "district") && special) return special.kind === "closest" ? t.results.why.nearest[from] : special.kind === "room" ? t.results.why.room(special.minutes) : t.results.why.backup(special.n);
  return r.kind === "nearest" || r.kind === "district" ? t.results.why.close : t.results.why[r.kind];
}

function Hours({ t, pick: { open, closesEarly, spot } }: { t: Copy; pick: Pick }) {
  if (open.state === "unknown") return null;
  return (
    <>
      <span className={open.state === "closed" || closesEarly ? "pick__shut" : undefined}>{open.state === "closed" ? t.results.closed : closesEarly ? t.results.closesEarly(open.close) : t.results.open(open.close)}</span>
      {spot.hoursFrom ? <span className="tag" data-testid="hours-from">{t.results.hoursFrom}</span> : null}
    </>
  );
}

function SpotLink({ locale, spot }: { locale: Locale; spot: SpotLite }) {
  return <Link prefetch={false} href={`/${locale}/place?id=${spot.id}`}>{spotName(spot, locale)}</Link>;
}

function Actions({ t, locale, spot, main }: { t: Copy; locale: Locale; spot: SpotLite; main: boolean }) {
  return (
    <div className="actions">
      <a className={main ? "button button--primary" : "button"} href={directions(spot)} target="_blank" rel="noopener noreferrer" data-testid="go-there"><Icon name="go" size={18} />{t.place.directions}</a>
      <Link prefetch={false} className="button" href={`/${locale}/place?id=${spot.id}`} aria-label={`${t.results.see}: ${spotName(spot, locale)}`} data-testid="see">{t.results.see}</Link>
      <SaveButton locale={locale} id={spot.id} name={spot.name} compact />
    </div>
  );
}

/** 時間軸：工作到幾點、走幾分鐘、幾點開會 */
function Route({ t, now, at, leave, walk }: { t: Copy; now: number; at: string | null; leave: string | null; walk: number }) {
  const { min } = taipeiNow(new Date(now));
  return (
    <ol className="route">
      <li className="route__work"><i className="dot" /><strong>{at ? `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}` : t.form.modes.work}</strong></li>
      <li className="route__walk" data-testid="leave"><strong>{leave ? t.option.leave(leave) : t.option.walk}</strong><span>{t.results.walk(walk)}</span></li>
      <li className="route__meet"><i className="square" /><strong>{at ?? t.form.modes.meet}</strong></li>
    </ol>
  );
}
