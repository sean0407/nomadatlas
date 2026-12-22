// 找不到的網址（建置成 404.html）。不經過版面，所以自己載入字型與樣式；語言未知，兩種語言都顯示。
import "@fontsource-variable/atkinson-hyperlegible-next";
import "./globals.css";
import type { Metadata } from "next";
import { getCopy } from "@/i18n";
import { HTML_LANG, LOCALES } from "@/i18n/locales";
import { BRAND } from "@/lib/site";

export const metadata: Metadata = { title: `${getCopy("en").notFound.title} | ${BRAND}`, robots: { index: false, follow: false } };

export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body>
        <main className="page page--narrow" id="main">
          {LOCALES.map((l) => {
            const t = getCopy(l).notFound;
            return (
              <section key={l} lang={HTML_LANG[l]} className="not-found">
                <h1>{t.title}</h1>
                <p><a href={`/${l}`}>{t.back}</a></p>
              </section>
            );
          })}
        </main>
      </body>
    </html>
  );
}
