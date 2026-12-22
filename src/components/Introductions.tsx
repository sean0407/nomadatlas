"use client";
// 地點頁的介紹區塊：署名、一句話、感謝人數；介紹者另外看得到「介紹這個地方」。
import { useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { absoluteDate } from "@/lib/format";
import type { SpotLive } from "@/spots/types";
import { send } from "./api";
import { IntroduceForm } from "./IntroduceForm";

export function Introductions({ locale, spotId, name, live, onSaved }: { locale: Locale; spotId: string; name: string; live: SpotLive; onSaved: () => void }) {
  const t = getCopy(locale);
  return (
    <section aria-labelledby="introduced" data-testid="introductions">
      <h2 id="introduced">{t.intro.title}</h2>
      {live.introductions.length ? (
        <ul className="intros">
          {live.introductions.map((i) => (
            <li key={i.id} data-testid="introduction">
              <p><strong id={`intro-${i.id}`}>{i.nickname}</strong> <span className="hint">{(i.onSite ? t.intro.onSite : t.intro.offSite)(absoluteDate(i.at, locale))}</span></p>
              {i.tip ? <p className="intros__tip">{i.tip}</p> : null}
              {i.thanks ? <p data-testid="thanks-count">{t.intro.thanks(i.thanks)}</p> : null}
              {i.own ? <p className="hint" data-testid="own">{t.intro.own}</p> : <Thanks locale={locale} id={i.id} thanked={i.thanked} onSaved={onSaved} />}
            </li>
          ))}
        </ul>
      ) : <p>{t.intro.none}</p>}
      {live.me ? <IntroduceForm locale={locale} spotId={spotId} name={name} nickname={live.me.nickname} mine={live.me.mine} onSaved={onSaved} /> : null}
    </section>
  );
}

function Thanks({ locale, id, thanked, onSaved }: { locale: Locale; id: number; thanked: boolean; onSaved: () => void }) {
  const t = getCopy(locale).intro;
  const [state, setState] = useState<"idle" | "busy" | "done" | string>(thanked ? "done" : "idle");
  if (state === "done") return <p role="status" className="hint" data-testid="thanked">{t.thanked}</p>;
  const press = async () => {
    setState("busy");
    const r = await send("POST", `/api/thanks/${id}`);
    setState(r.ok ? "done" : r.error === "own" ? t.own : r.error === "limited" ? t.limited : t.failed);
    if (r.ok) onSaved();
  };
  return (
    <>
      <p><button type="button" className="button" aria-describedby={`intro-${id}`} disabled={state === "busy"} onClick={press} data-testid="thank">{t.thank}</button></p>
      <p role="status" className={state === "idle" || state === "busy" ? undefined : "notice notice--warn"}>{state === "idle" || state === "busy" ? "" : state}</p>
    </>
  );
}
