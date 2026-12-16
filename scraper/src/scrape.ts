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
import { parseGame, parseLeague, parseSchedule, slugify, splitArena, type ScheduleRow } from './parse.ts';
import { currentSeason, todayInVienna } from './season.ts';
import { arenaLabelExpected, chooseArena, homeTeamListed, playsAbroad } from './venues.ts';

interface LeagueConfig extends League {
  /** May have no schedule this season (yet): skip quietly instead of aborting. */
  optional?: true;
}

const LEAGUES: LeagueConfig[] = [
  { slug: 'u12', label: 'U12' },
  { slug: 'u13', label: 'U13', optional: true },
  { slug: 'u14', label: 'U14' },
  { slug: 'u15', label: 'U15', optional: true },
  { slug: 'u16', label: 'U16' },
  { slug: 'u17', label: 'U17', optional: true },
  { slug: 'u18', label: 'U18' },
  { slug: 'u20', label: 'U20' },
  { slug: 'ice', label: 'ICE' },
  { slug: 'alps', label: 'Alps' },
  { slug: 'oeel', label: 'ÖEL' },
  { slug: 'debl', label: 'DEBL' },
  { slug: 'debl2', label: 'DEBL2' },
];

/** `&spiele=` for the league page: list every game of the season, not just the next few. */
const ALL_GAMES = 2000;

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

const unlistedTeams = new Set<string>();
const oddArenas = new Set<string>();

for (const league of leagues) {
  const base = `/game-center/${league.slug}`;
  const listPayload = await fetchRsc(`${base}?saison=${season}&spiele=${ALL_GAMES}`);
  const page = parseLeague(listPayload, league.slug);
  const seasonId = page.seasonId;
  if (!seasonId || page.teams.length === 0) {
    if (league.optional) console.log(`${league.label.padEnd(6)} no schedule this season, skipped`);
    else problems.push(`${league.label}: ${seasonId ? 'no teams found' : 'no season id found'}`);
    continue;
  }

  // The league list has every game of the season. Team pages are read as well in case the list
  // is ever cut short; they alone are not enough (ÖEL West team pages list no games).
  const schedule = new Map<string, ScheduleRow>();
  for (const row of parseSchedule(listPayload)) schedule.set(row.id, row);
  for (const team of page.teams) {
    for (const row of parseSchedule(await fetchRsc(`${base}/team/${team.id}?saison=${seasonId}`))) {
      if (!schedule.has(row.id)) schedule.set(row.id, row);
    }
  }
  if (schedule.size === 0) {
    if (league.optional) console.log(`${league.label.padEnd(6)} no games this season, skipped`);
    else problems.push(`${league.label}: teams found but no games`);
    continue;
  }

  const upcoming = [...schedule.values()].filter((r) => r.date >= today);
  let tba = 0;
  let fromHomeTeam = 0;
  let abroad = 0;
  for (const row of upcoming) {
    if (!homeTeamListed(league.slug, row.home)) unlistedTeams.add(`${league.slug}: ${row.home}`);
    if (playsAbroad(league.slug, row.home)) {
      abroad++;
      continue;
    }
    const path = row.path ?? `${base}/spiel/${row.id}?saison=${seasonId}`;
    const parsed = parseGame(await fetchRsc(path));
    // Count on the page as parsed, before the home-arena fallback: a missing arena field
    // points to a changed layout even when the fallback can fill the gap.
    if (parsed.arenaStatus === 'missing') {
      missingArenaField++;
      console.warn(`  no arena field: ${path}`);
    } else if (parsed.arenaStatus === 'tba') {
      tba++;
    }
    const detail = chooseArena(league.slug, row.home, parsed);
    let arenaId: string | null = null;
    if (detail.arena) {
      if (!parsed.arena) fromHomeTeam++;
      if (!arenaLabelExpected(league.slug, detail.arena)) oddArenas.add(`${league.slug}: ${detail.arena}`);
      arenaId = slugify(detail.arena);
      if (!arenas.has(arenaId)) arenas.set(arenaId, { id: arenaId, label: detail.arena, ...splitArena(detail.arena) });
    }
    games.push({
      id: row.id,
      league: league.slug,
      date: row.date,
      time: row.time ?? parsed.time,
      arenaId,
      home: row.home,
      away: row.away,
      homeShort: row.homeShort,
      awayShort: row.awayShort,
      url: new URL(path.split('?')[0]!, 'https://www.eishockey.at').href + `?saison=${seasonId}`,
    });
  }
  console.log(
    `${league.label.padEnd(6)} teams ${String(page.teams.length).padStart(2)}  season games ${String(schedule.size).padStart(3)}  upcoming ${String(upcoming.length).padStart(3)}` +
      `  arena not announced ${tba}${fromHomeTeam ? ` (home arena used ${fromHomeTeam})` : ''}${abroad ? `  abroad (skipped) ${abroad}` : ''}`,
  );
}

if (unlistedTeams.size) {
  console.warn(`\nHome teams missing in scraper/src/venues.ts HOME_ARENA:\n - ${[...unlistedTeams].join('\n - ')}`);
}
if (oddArenas.size) {
  console.warn(
    `\nUnexpected arena labels (not "City - Name", or not a home arena of a senior league); check ARENA_ALIASES / HOME_ARENA in scraper/src/venues.ts:\n - ${[...oddArenas].join('\n - ')}`,
  );
}

if (games.length === 0) problems.push('no upcoming games in the selected leagues');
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
  leagues: leagues.filter((l) => games.some((g) => g.league === l.slug)).map(({ slug, label }) => ({ slug, label })),
  arenas: [...arenas.values()].sort((a, b) => a.label.localeCompare(b.label, 'de')),
  games,
};
mkdirSync(dirname(args.out), { recursive: true });
writeFileSync(args.out, JSON.stringify(data, null, 1) + '\n');
console.log(`\n${games.length} upcoming games at ${arenas.size} arenas -> ${args.out} (${requestCount} requests)`);
