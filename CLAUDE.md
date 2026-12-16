# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

Requires Node ≥ 22.18 (the scraper runs as TypeScript directly via `node`, no build step).

```bash
npm ci
npm test                                  # vitest, parser tests against scraper/test/fixtures
npx vitest run -t "name"                  # single test by name
npm run typecheck                         # tsc --noEmit
npm run scrape -- --league u12            # one league (~20 s); omit --league for all (~5 min)
npm run scrape -- --season 2026-27 --out path.json
npm run dev                               # Vite dev server (root: web/) using scraped data
npm run build                             # tsc --noEmit && vite build -> dist/
```

## Architecture

Two independent halves connected by one JSON file, `web/public/data/games.json`, whose shape is defined in [web/src/types.ts](web/src/types.ts) (imported by both the scraper and the site).

- **Scraper** (`scraper/src/`): eishockey.at is a Next.js app with no public API, so it fetches the React Server Components payload (`?_rsc` + header `RSC: 1`) and parses it. Flow in [scrape.ts](scraper/src/scrape.ts): league page with `&spiele=2000` → teams + season id + full game list → each team page (merged; ÖEL West team pages are empty, so the league list is required) → each upcoming game page (arena). Game ids are uuids, except ICE (`icehl-8360`). `parse.ts` holds all payload parsing; [venues.ts](scraper/src/venues.ts) the hand-kept senior-league data (home arena per team, `null` = abroad → game skipped, arena name aliases to youth labels); the scraper warns when it needs an entry; `rsc.ts` the RSC format handling; `http.ts` fetching (tracks request count); `season.ts` season label (new season starts 1 July) and Vienna-timezone "today". Leagues marked `optional` (U13/U15/U17) are skipped while they have no schedule. The scraper aborts without writing output if the layout seems changed (no teams, no games, or >20 % of upcoming games missing the arena field). Arena "Noch nicht bekannt" is legitimate and not counted as missing.
- **Site** (`web/`): Vite + plain TypeScript, no framework. `render.ts` renders; arena/category selection is persisted in URL query (`?arena=...&liga=u12,u14`). Vite `base` is `./` and output goes to `dist/`.
- **CI** ([.github/workflows/collect.yml](.github/workflows/collect.yml)): Thursdays 04:00 UTC (and manual) runs test → scrape → build, then commits `dist/` to the `chore/page` branch, which GitHub Pages serves. The repo uses **SHA-256 object ids**, so the workflow checks out with plain `git` instead of `actions/checkout` — don't "simplify" that.

## When eishockey.at changes its layout

Save fresh payloads into `scraper/test/fixtures/` (`curl -H 'RSC: 1' 'https://www.eishockey.at/game-center/u12?saison=2026-27&_rsc'`), update the tests, then fix `scraper/src/parse.ts`.
