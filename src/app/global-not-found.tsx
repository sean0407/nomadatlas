// 找不到的網址（建置成 404.html）。不經過版面，所以自己載入字型與樣式；語言未知，兩種語言都顯示。
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./globals.css";
import "./spots.css";
import type { Metadata } from "next";
import { Mark } from "@/components/Icon";
import { getCopy } from "@/i18n";
import { HTML_LANG, LOCALES } from "@/i18n/locales";
import { BRAND } from "@/lib/site";

export const metadata: Metadata = { title: `${getCopy("en").notFound.title} | ${BRAND}`, robots: { index: false, follow: false } };

export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body>
        <header className="site-header"><div className="site-header__inner"><a href={`/${LOCALES[0]}`} className="brand"><Mark />{BRAND}</a></div></header>
        <main className="page not-found" id="main">
          {LOCALES.map((l) => {
            const t = getCopy(l).notFound;
            return (
              <section key={l} lang={HTML_LANG[l]} className="empty">
                <h1>{t.title}</h1>
                <a className="button button--primary" href={`/${l}`}>{t.back}</a>
              </section>
            );
          })}
        </main>
      </body>
    </html>
  );
}
