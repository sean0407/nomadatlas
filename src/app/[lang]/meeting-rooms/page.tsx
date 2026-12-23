import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { RoomList, type Room } from "@/components/RoomList";
import { getCopy } from "@/i18n";
import { HTML_LANG } from "@/i18n/locales";
import { localeOf } from "@/i18n/params";
import { absoluteDate } from "@/lib/format";
import { alternates, siteUrl } from "@/lib/site";
import { readSpaces } from "@/lib/spaces";
import { DISTRICTS } from "@/spots/config";

/** 只列會議室；只有座位的據點不算 */
function rentable() {
  const { spaces, operators } = readSpaces();
  const rooms = spaces.filter((s) => s.room);
  return { spaces: rooms, operators: Object.fromEntries(Object.entries(operators).filter(([id]) => rooms.some((s) => s.operator === id))) };
}

export async function generateMetadata({ params }: PageProps<"/[lang]/meeting-rooms">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang).rooms;
  const { spaces, operators } = rentable();
  return { title: t.title, description: t.metaDescription(spaces.length, Object.keys(operators).length), alternates: alternates(lang, "/meeting-rooms") };
}

export default async function MeetingRoomsPage({ params }: PageProps<"/[lang]/meeting-rooms">) {
  const lang = await localeOf(params);
  const copy = getCopy(lang);
  const t = copy.rooms;
  const { spaces, operators } = rentable();
  const zh = lang !== "en";
  const checked = Object.values(operators).map((o) => o.checked).sort()[0]!;
  const rooms: Room[] = DISTRICTS.flatMap((d) => spaces.filter((s) => s.district === d.id).map((s) => {
    const o = operators[s.operator]!;
    const day = s.hours?.weekday;
    return {
      id: s.id, name: zh ? s.name : s.nameEn, operatorId: s.operator, operator: zh ? o.zh : o.en, district: d.id, districtName: zh ? d.zh : d.en, address: s.address, seat: s.seat, url: o.url, how: o.how,
      min: o.minMinutes && o.stepMinutes ? copy.paid.min(o.minMinutes, o.stepMinutes) : null,
      hours: day && day !== "closed" ? `${copy.place.weekday} ${day.open}–${day.close}` : null,
    };
  }));
  // 只寫頁面上看得到的內容
  const list = {
    "@context": "https://schema.org", "@type": "ItemList", name: t.title, inLanguage: HTML_LANG[lang], numberOfItems: rooms.length,
    itemListElement: rooms.map((r, i) => ({
      "@type": "ListItem", position: i + 1,
      item: { "@type": "Place", name: r.name, url: `${siteUrl()}/${lang}/place?id=${r.id}`, address: { "@type": "PostalAddress", streetAddress: r.address, addressLocality: zh ? "台北市" : "Taipei", addressCountry: "TW" } },
    })),
  };
  return (
    <main className="page page--wide">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(list).replace(/</g, "\\u003c") }} />
      <div className="page-title">
        <h1>{t.title}</h1>
        <p className="lede">{t.lede(rooms.length, absoluteDate(checked, lang))}</p>
      </div>
      <RoomList locale={lang} rooms={rooms} />
      <p className="hint">{t.price} {copy.paid.note}</p>
      <section className="prose">
        <h2>{t.callTitle}</h2>
        {t.call.map((x) => <p key={x}>{x}</p>)}
        <p><Link className="button button--primary" href={`/${lang}?mode=mix`}><Icon name="find" size={18} />{t.find}</Link></p>
      </section>
    </main>
  );
}
