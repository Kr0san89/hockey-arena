/**
 * Collect all upcoming games of the configured leagues, with their arena,
 * and write them to web/public/data/games.json.
 *
 *   node scraper/src/scrape.ts [--league u12[,u14]] [--season 2026-27] [--out path]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import type { Arena, Dataset, Game, League } from '../../web/src/types.ts';
import { fetchRsc, requestCount } from './http.ts';
import { parseGame, parseLeague, parseTeamPage, slugify, splitArena, type ScheduleRow } from './parse.ts';
import { currentSeason, todayInVienna } from './season.ts';

const LEAGUES: League[] = [
  { slug: 'u12', label: 'U12' },
  { slug: 'u14', label: 'U14' },
  { slug: 'u16', label: 'U16' },
  { slug: 'u18', label: 'U18' },
  { slug: 'u20', label: 'U20' },
  { slug: 'debl', label: 'DEBL' },
  { slug: 'debl2', label: 'DEBL2' },
];

/**
 * Abort (and publish nothing) if more than this share of upcoming games has no arena
 * field at all. Games whose arena is explicitly "Noch nicht bekannt" don't count.
 */
const MAX_MISSING_ARENA = 0.2;

const { values: args } = parseArgs({
  options: {
    league: { type: 'string' },
    season: { type: 'string' },
    out: { type: 'string', default: 'web/public/data/games.json' },
  },
});

const season = args.season ?? currentSeason();
const today = todayInVienna();
const wanted = args.league ? args.league.split(',').map((s) => s.trim()) : null;
const leagues = wanted ? LEAGUES.filter((l) => wanted.includes(l.slug)) : LEAGUES;
if (wanted && leagues.length !== wanted.length) {
  throw new Error(`unknown league in "${args.league}"; known: ${LEAGUES.map((l) => l.slug).join(', ')}`);
}

const games: Game[] = [];
const arenas = new Map<string, Arena>();
const problems: string[] = [];
let missingArenaField = 0;

for (const league of leagues) {
  const base = `/game-center/${league.slug}`;
  const page = parseLeague(await fetchRsc(`${base}?saison=${season}`), league.slug);
  if (page.teams.length === 0) problems.push(`${league.label}: no teams found`);

  const schedule = new Map<string, ScheduleRow>();
  for (const team of page.teams) {
    for (const row of parseTeamPage(await fetchRsc(`${base}/team/${team.id}?saison=${page.seasonId}`))) {
      if (!schedule.has(row.id)) schedule.set(row.id, row);
    }
  }
  if (page.teams.length > 0 && schedule.size === 0) problems.push(`${league.label}: teams found but no games`);

  const upcoming = [...schedule.values()].filter((r) => r.date >= today);
  let tba = 0;
  for (const row of upcoming) {
    const path = row.path ?? `${base}/spiel/${row.id}?saison=${page.seasonId}`;
    const detail = parseGame(await fetchRsc(path));
    let arenaId: string | null = null;
    if (detail.arena) {
      arenaId = slugify(detail.arena);
      if (!arenas.has(arenaId)) arenas.set(arenaId, { id: arenaId, label: detail.arena, ...splitArena(detail.arena) });
    } else if (detail.arenaStatus === 'tba') {
      tba++;
    } else {
      missingArenaField++;
      console.warn(`  no arena field: ${path}`);
    }
    games.push({
      id: row.id,
      league: league.slug,
      date: row.date,
      time: row.time ?? detail.time,
      arenaId,
      home: row.home,
      away: row.away,
      homeShort: row.homeShort,
      awayShort: row.awayShort,
      url: new URL(path.split('?')[0]!, 'https://www.eishockey.at').href + `?saison=${page.seasonId}`,
    });
  }
  console.log(
    `${league.label.padEnd(6)} teams ${String(page.teams.length).padStart(2)}  season games ${String(schedule.size).padStart(3)}  upcoming ${String(upcoming.length).padStart(3)}  arena not announced ${tba}`,
  );
}

if (games.length > 0 && missingArenaField / games.length > MAX_MISSING_ARENA) {
  problems.push(`${missingArenaField}/${games.length} game pages without an arena field — page layout changed?`);
}
if (problems.length) {
  console.error(`\nAborting, nothing written:\n - ${problems.join('\n - ')}`);
  process.exit(1);
}

games.sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.league.localeCompare(b.league));
const data: Dataset = {
  generatedAt: new Date().toISOString(),
  season,
  leagues: leagues.filter((l) => games.some((g) => g.league === l.slug)),
  arenas: [...arenas.values()].sort((a, b) => a.label.localeCompare(b.label, 'de')),
  games,
};
mkdirSync(dirname(args.out), { recursive: true });
writeFileSync(args.out, JSON.stringify(data, null, 1) + '\n');
console.log(`\n${games.length} upcoming games at ${arenas.size} arenas -> ${args.out} (${requestCount} requests)`);
