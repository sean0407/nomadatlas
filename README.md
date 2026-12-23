# NomadAtlas

**Where should you work or meet?** Say how long you have and whether you have a call. NomadAtlas gives you three choices in Taipei and says why.

[繁體中文](README.zh-TW.md)

![Where should you work or meet?](public/og.png)

Public beta. Taipei only. Free, with no ads and no accounts for people looking for a place.

## What it does

- **Work**: three cafés, libraries or coworking spaces nearby, ranked by what you need (outlets, Wi-Fi, quiet, calls, long stays).
- **Work, then a call**: one place where people confirmed calls are fine, or work in one place and walk to a meeting room, with the time to leave, or book a room for the whole time.
- **Just meet**: the closest rooms you can book by the hour, and places where calls are fine.

Every condition says who confirmed it, when, and whether they were there. If nobody has, it says so. The site never estimates prices, ratings or crowd levels, and places can't pay to rank higher.

## Privacy

- When you look for a place, your exact location is only used in your browser. It is never sent to the server or put in the address.
- When you report from a place, your location is sent once to check that you are there. It is not stored or logged.
- No analytics scripts and no third-party requests. The street map is served from this site.

## How it is built

| Part | What |
|---|---|
| Pages | Next.js static export, served by Cloudflare Workers static assets |
| API | One small Cloudflare Worker (`worker/`, `src/server/`) |
| Database | Neon Postgres through Hyperdrive. It only holds what people contribute |
| Places | Overture Maps (`data/places.json`) and paid spaces checked by hand on the operators' own sites (`data/spaces.json`) |
| Map | MapLibre with OpenStreetMap tiles stored in `public/tiles/`; the rivers on the home page (`src/spots/water.json`) come from the same tiles, via `scripts/build-water.ts` |

It is designed to run on the free plans of Cloudflare, Neon and GitHub Actions.

## Run it locally

You need Node.js 24 or later and a local Postgres.

```bash
npm ci
createdb nomadatlas_test
npx tsx tests/e2e/seed.ts
npm run build
npx wrangler dev
```

`tests/e2e/seed.ts` rebuilds the `nomadatlas_test` database with fictional places. Set `TEST_DATABASE_URL` if yours isn't `postgresql://postgres:postgres@127.0.0.1:5432/nomadatlas_test`, and change `localConnectionString` in `wrangler.jsonc` to match.

All tests run in GitHub Actions. See [CONTRIBUTING.md](CONTRIBUTING.md). To run your own copy, see [docs/operations.md](docs/operations.md) (Chinese).

## Licence

Code: [MIT](LICENSE). Data and map tiles have their own licences, listed in [DATA-LICENSES.md](DATA-LICENSES.md).
