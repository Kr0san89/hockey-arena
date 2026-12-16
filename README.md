# hockey-arena

Upcoming ÖEHV games (U12–U20, ICE, Alps, ÖEL, DEBL, DEBL2) **per arena**, scraped weekly from the
[eishockey.at Game Center](https://www.eishockey.at/game-center) and shown on a small static page.

## How it works

- **Scraper** (`scraper/`): eishockey.at is a Next.js app without a public API, so the scraper
  reads the React Server Components payload (`?_rsc` + header `RSC: 1`):
  1. league page with `&spiele=2000` → teams, internal season id and every game of the season
  2. each team page → the team's full season (merged with 1., in case the list is cut short)
  3. each upcoming game page → arena (`Spielinformationen → Arena`)

  U13/U15/U17 are skipped while eishockey.at has no schedule for them. There is no data for
  U11 and younger (friendly tournaments only).
  Senior leagues (ICE, Alps, ÖEL) use the hand-kept table `scraper/src/venues.ts`: home arena
  per team (Alps game pages rarely name the arena), `null` for teams abroad (their home games
  are left out), and aliases mapping ICE arena names to the youth-league labels. The scraper
  warns when a team or arena is missing there.

  Output: `web/public/data/games.json`. The run aborts without writing anything if the
  page layout seems to have changed (no teams, no games, or arena field missing on >20 % of games).
  Arenas shown as "Noch nicht bekannt" on eishockey.at are normal for games weeks ahead.
- **Site** (`web/`): Vite + TypeScript, no framework. Pick an arena, filter by category.
  The selection is kept in the URL, e.g. `?arena=innsbruck-tiwag-arena&liga=u12,u14`.
- **PWA**: `web/public/manifest.webmanifest`, `sw.js` and `icons/` make the site installable and
  usable offline (network first for `games.json` and pages, cache first for assets). Bump `VERSION` in
  `sw.js` to invalidate old caches. The service worker is only registered in production builds.
- **Action** (`.github/workflows/collect.yml`): every Thursday 04:00 UTC (and manually),
  scrape → test → build → commit `dist/` (site + `data/games.json`) to branch `chore/page`.
  GitHub Pages serves that branch.

## Development

Requires Node ≥ 22.18 (runs the TypeScript scraper directly).

```bash
npm ci
npm test                          # parser tests against saved payloads in scraper/test/fixtures
npm run scrape -- --league u12    # one league (~20 s); without --league: all (~5 min)
npm run dev                       # site with the scraped data
npm run build                     # -> dist/
```

When eishockey.at changes its layout, save fresh payloads into `scraper/test/fixtures/`
(`curl -H 'RSC: 1' 'https://www.eishockey.at/game-center/u12?saison=2026-27&_rsc'`) and fix `scraper/src/parse.ts`.

## Setup GitHub Pages

Settings → Pages → Build and deployment → *Deploy from a branch* → `chore/page` / `(root)`.
