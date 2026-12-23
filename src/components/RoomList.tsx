"use client";
// 會議室清單：按行政區篩選。沒有程式也看得到全部。
import Link from "next/link";
import { useState } from "react";
import { getCopy } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import type { DistrictId } from "@/spots/config";
import { countUse } from "./count";
import { Icon, Shape } from "./Icon";

export interface Room {
  id: string;
  name: string;
  operatorId: string;
  operator: string;
  district: DistrictId;
  districtName: string;
  address: string;
  room: boolean;
  seat: boolean;
  url: string;
  how: "online" | "contact";
  min: string | null;
  hours: string | null;
}

export function RoomList({ locale, rooms }: { locale: Locale; rooms: Room[] }) {
  const t = getCopy(locale);
  const [district, setDistrict] = useState<DistrictId | "all">("all");
  const districts = [...new Map(rooms.map((r) => [r.district, r.districtName]))];
  const options = [["all", t.rooms.all, rooms.length] as const, ...districts.map(([id, name]) => [id, name, rooms.filter((r) => r.district === id).length] as const)];
  return (
    <>
      <fieldset className="chips">
        <legend className="visually-hidden">{t.rooms.filter}</legend>
        {options.map(([id, name, n]) => (
          <label key={id} className="chip"><input type="radio" name="district" checked={district === id} onChange={() => setDistrict(id)} data-testid={`rooms-${id}`} /><span>{name} <small>{n}</small></span></label>
        ))}
      </fieldset>
      <ul className="rooms" data-testid="rooms">
        {rooms.map((r) => (
          <li key={r.id} hidden={district !== "all" && r.district !== district}>
            <h2><Link prefetch={false} href={`/${locale}/place?id=${r.id}`}>{r.name}</Link></h2>
            <p className="rooms__meta"><Shape kind="meet" />{[r.districtName, r.room ? t.rooms.rooms : null, r.seat ? t.rooms.seats : null].filter(Boolean).join(locale === "en" ? ", " : "、")}</p>
            <p>{r.address}</p>
            {r.min || r.hours ? <p className="hint">{[r.min, r.hours].filter(Boolean).join(locale === "en" ? ". " : "。")}</p> : null}
            <a className="button" href={r.url} target="_blank" rel="noopener noreferrer" onClick={() => countUse(`book_${r.operatorId}`)}>{r.how === "online" ? t.paid.goBook(r.operator) : t.paid.contact(r.operator)}<Icon name="out" size={16} /></a>
          </li>
        ))}
      </ul>
    </>
  );
}
