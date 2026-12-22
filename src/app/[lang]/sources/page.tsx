import type { Metadata } from "next";
import placesFile from "../../../../data/places.json";
import spaces from "../../../../data/spaces.json";
import tiles from "../../../../public/tiles/info.json";
import { absoluteDate, formatNumber } from "@/lib/format";
import { REPO } from "@/lib/site";
import type { PlacesFile } from "@/spots/places";
import { getCopy } from "@/i18n";
import { localeOf } from "@/i18n/params";
import { alternates } from "@/lib/site";

const LICENCE_URL: Record<string, string> = {
  "CDLA-Permissive-2.0": "https://cdla.dev/permissive-2-0/",
  "Apache-2.0": "https://www.apache.org/licenses/LICENSE-2.0",
  "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
};

export async function generateMetadata({ params }: PageProps<"/[lang]/sources">): Promise<Metadata> {
  const lang = await localeOf(params);
  const t = getCopy(lang);
  return { title: t.sources.page, description: t.sources.pageLede, alternates: alternates(lang, "/sources") };
}

export default async function SourcesPage({ params }: PageProps<"/[lang]/sources">) {
  const lang = await localeOf(params);
  const t = getCopy(lang).sources;
  const { release, downloadedAt, places, licences } = placesFile as unknown as PlacesFile;
  const operators = Object.entries(spaces.operators);
  const rows = Object.entries(licences).map(([k, n]) => ({ dataset: k.split("|")[0]!, licence: k.split("|")[1]!, n })).sort((a, b) => b.n - a.n);
  const build = `${tiles.build.slice(0, 4)}-${tiles.build.slice(4, 6)}-${tiles.build.slice(6)}`;
  return (
    <main className="page page--narrow spots how">
      <div className="page-title">
        <h1>{t.page}</h1>
        <p className="lede">{t.pageLede}</p>
      </div>
      <section data-testid="spot-sources">
        <h2>{t.title}</h2>
        <p>{t.intro(formatNumber(places.length, lang), release, absoluteDate(downloadedAt, lang))}</p>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t.title}>
          <table>
            <thead><tr><th scope="col">{t.dataset}</th><th scope="col">{t.licence}</th><th scope="col">{t.places}</th></tr></thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.dataset + l.licence}>
                  <th scope="row">{l.dataset === "meta" ? "Meta" : l.dataset}</th>
                  <td><a href={LICENCE_URL[l.licence]} rel="noopener noreferrer">{l.licence}</a></td>
                  <td>{l.n ? formatNumber(l.n, lang) : t.stationsOnly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="hint"><a href="https://docs.overturemaps.org/attribution/" rel="noopener noreferrer">{t.credit}</a></p>
        <p className="hint">
          {t.foursquare}{" "}
          <a href="https://opensource.foursquare.com/places-notice-txt/" rel="noopener noreferrer">{t.notice}</a>{" "}
          <a href={LICENCE_URL["Apache-2.0"]} rel="noopener noreferrer">{t.apache}</a>
        </p>
      </section>
      <section>
        <h2>{t.spacesTitle}</h2>
        <p>{t.spacesIntro(spaces.spaces.length)}</p>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={t.spacesTitle}>
          <table>
            <thead><tr><th scope="col">{t.operator}</th><th scope="col">{t.places}</th><th scope="col">{t.checkedOn}</th></tr></thead>
            <tbody>
              {operators.map(([id, o]) => (
                <tr key={id}>
                  <th scope="row"><a href={o.source} rel="noopener noreferrer" target="_blank">{lang === "en" ? o.en : o.zh}</a></th>
                  <td>{spaces.spaces.filter((s) => s.operator === id).length}</td>
                  <td>{absoluteDate(o.checked, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section>
        <h2>{t.mapTitle}</h2>
        <p>{t.mapText(absoluteDate(build, lang))} <a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank">{t.osm}</a></p>
      </section>
      <section>
        <h2>{t.codeTitle}</h2>
        <p>{t.codeText} <a href={REPO} rel="noopener noreferrer" target="_blank">{getCopy(lang).footer.code}</a></p>
      </section>
    </main>
  );
}
