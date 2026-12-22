"use client";
import { useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { districtName } from "@/spots/config";
import type { SpotLite } from "@/spots/types";
import { spotName } from "./Paid";
import { useSpots } from "./useSpots";

const plain = (s: string) => s.normalize("NFKC").toLowerCase();

/** 用名稱找地方；純會議室不列（那裡沒有「適不適合坐下來工作」可以回報） */
export function SearchPlaces({ locale, label, item }: { locale: Locale; label: string; item: (s: SpotLite, name: string) => React.ReactNode }) {
  const t = getCopy(locale);
  const [q, setQ] = useState("");
  const spots = useSpots();
  const text = plain(q).trim();
  const enough = [...text].length >= 2;
  const hits = enough && spots.data ? spots.data.spots.filter((s) => s.category !== "room" && (plain(s.name).includes(text) || (s.nameEn && plain(s.nameEn).includes(text)))).slice(0, 10) : [];
  return (
    <div className="field">
      <label htmlFor="search">{label}</label>
      <input id="search" type="search" value={q} autoComplete="off" aria-describedby="search-hint" onChange={(e) => setQ(e.target.value)} data-testid="search" />
      <p className="hint" id="search-hint" role="status">{!enough ? t.me.searchHint : spots.status === "loading" ? t.results.loading : spots.status === "error" ? t.results.error : hits.length ? "" : t.me.searchNone}</p>
      {hits.length ? (
        <ul className="rows" data-testid="search-results">
          {hits.map((s) => (
            <li key={s.id}><div>{item(s, spotName(s, locale))}<span className="hint">{t.category[s.category]}{locale === "en" ? ", " : "，"}{districtName(s.district, locale !== "en")}</span></div></li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
