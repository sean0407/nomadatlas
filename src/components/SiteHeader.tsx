"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getCopy } from "@/i18n";
import { HTML_LANG, LOCALES, type Locale } from "@/i18n/locales";
import { BRAND } from "@/lib/site";
import { Icon, Mark } from "./Icon";

// 手機的選單固定在畫面下方，拇指按得到；電腦在頁首（見 globals.css）
export function SiteHeader({ locale }: { locale: Locale }) {
  const t = getCopy(locale).nav;
  const pathname = (usePathname() ?? `/${locale}`).replace(/\/$/, "");
  const rest = pathname.replace(/^\/(?:en|zh-tw)(?=\/|$)/, "");
  const links = [
    { href: `/${locale}`, label: t.find, icon: "find" },
    { href: `/${locale}/report`, label: t.report, icon: "report" },
    { href: `/${locale}/mine`, label: t.mine, icon: "save" },
  ] as const;
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link href={`/${locale}`} prefetch={false} className="brand">
          <Mark />
          {BRAND}
        </Link>
        <nav className="site-nav" aria-label={t.label}>
          <ul>
            {links.map((l) => <li key={l.href}><Link href={l.href} prefetch={false} aria-current={pathname === l.href ? "page" : undefined}><Icon name={l.icon} size={22} />{l.label}</Link></li>)}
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
