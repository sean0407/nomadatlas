"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getCopy } from "@/i18n";
import { HTML_LANG, LOCALES, type Locale } from "@/i18n/locales";
import { BRAND } from "@/lib/site";

export function SiteHeader({ locale }: { locale: Locale }) {
  const t = getCopy(locale).nav;
  const pathname = (usePathname() ?? `/${locale}`).replace(/\/$/, "");
  const rest = pathname.replace(/^\/(?:en|zh-tw)(?=\/|$)/, "");
  const links = [
    { href: `/${locale}`, label: t.find },
    { href: `/${locale}/report`, label: t.report },
    { href: `/${locale}/mine`, label: t.mine },
    { href: `/${locale}/how`, label: t.how },
  ];
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href={`/${locale}`} className="brand">
          <svg className="brand__mark" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="12" cy="12" r="6.5" fill="none" stroke="#1f6b8c" strokeWidth="1.5" />
            <circle cx="12" cy="12" r="2.5" fill="#1f6b8c" />
          </svg>
          {BRAND}
        </Link>
        <nav className="site-nav" aria-label={t.label}>
          <ul>
            {links.map((l) => <li key={l.href}><Link href={l.href} aria-current={pathname === l.href ? "page" : undefined}>{l.label}</Link></li>)}
          </ul>
        </nav>
        <div className="lang-switch" role="group" aria-label={t.language}>
          {LOCALES.map((l) => {
            // 查詢字串與 # 後面的內容只有瀏覽器知道，按下前才補上，換語言才會留在同一個結果
            const complete = (e: React.SyntheticEvent<HTMLAnchorElement>) => { e.currentTarget.href = `/${l}${rest}${window.location.search}${window.location.hash}`; };
            return (
              <a key={l} href={`/${l}${rest}`} hrefLang={HTML_LANG[l]} lang={HTML_LANG[l]} aria-current={l === locale ? "true" : undefined} data-testid={`lang-${l}`}
                onPointerDown={complete} onFocus={complete} onClick={complete}>
                {t.langName[l]}
              </a>
            );
          })}
        </div>
      </div>
    </header>
  );
}
