import "@fontsource-variable/atkinson-hyperlegible-next";
import "../globals.css";
import "../spots.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/SiteHeader";
import { getCopy } from "@/i18n";
import { HTML_LANG, INTL_LOCALE, LOCALES } from "@/i18n/locales";
import { localeOf } from "@/i18n/params";
import { BRAND, REPO, siteUrl } from "@/lib/site";

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  const images = [{ url: "/og.png", width: 1200, height: 630, alt: `${BRAND}: ${t.title}` }];
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: BRAND, template: `%s | ${BRAND}` },
    description: t.metaDescription,
    applicationName: BRAND,
    openGraph: { type: "website", siteName: BRAND, title: `${t.metaTitle} | ${BRAND}`, description: t.metaDescription, locale: INTL_LOCALE[lang].replace("-", "_"), images },
    twitter: { card: "summary_large_image", title: `${t.metaTitle} | ${BRAND}`, description: t.metaDescription, images: ["/og.png"] },
    icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
    manifest: "/manifest.webmanifest",
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#18303f" };

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return (
    <html lang={HTML_LANG[lang]} suppressHydrationWarning>
      <body>
        <a className="skip-link" href="#main">{t.nav.skip}</a>
        <SiteHeader locale={lang} />
        <div id="main">{children}</div>
        <footer className="site-footer">
          <div className="site-footer__inner">
            <p>{t.footer.beta}</p>
            <ul>
              <li><Link href={`/${lang}/meeting-rooms`}>{t.rooms.link}</Link></li>
              <li><Link href={`/${lang}/how`}>{t.nav.how}</Link></li>
              <li><Link href={`/${lang}/about`}>{t.nav.about}</Link></li>
              <li><Link href={`/${lang}/sources`}>{t.nav.sources}</Link></li>
              <li><Link href={`/${lang}/privacy`}>{t.nav.privacy}</Link></li>
              <li><Link href={`/${lang}/terms`}>{t.nav.terms}</Link></li>
              <li><a href={REPO} rel="noopener noreferrer" target="_blank">{t.footer.code}</a></li>
            </ul>
          </div>
        </footer>
      </body>
    </html>
  );
}
