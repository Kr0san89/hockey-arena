import { asElement, className, elements, parseRows, textOf } from './rsc.ts';

/** Game ids: hockeydata uuid, or e.g. "icehl-8360" for the ICE Hockey League. */
const GAME_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[a-z]+-\d+)$/;
const DATE_TIME = /(\d{2})\.(\d{2})\.(\d{4})(?:\s*·\s*(\d{1,2}:\d{2}))?/;

export interface TeamRef {
  id: number;
  name: string;
}

export interface LeaguePage {
  /** Division id used in `?saison=` of team and game links; null if the season has no schedule (yet). */
  seasonId: string | null;
  teams: TeamRef[];
}

export interface ScheduleRow {
  id: string;
  date: string;
  time: string | null;
  home: string;
  away: string;
  homeShort?: string;
  awayShort?: string;
  /** Path of the game detail page, e.g. /game-center/u12/spiel/<uuid>?saison=21582 */
  path: string | null;
}

export interface GameDetail {
  home: string | null;
  away: string | null;
  date: string | null;
  time: string | null;
  /** e.g. "Innsbruck - TIWAG Arena"; null unless arenaStatus is "known". */
  arena: string | null;
  /**
   * known: arena found. tba: the page says "Noch nicht bekannt" (normal for games weeks ahead).
   * missing: no arena field found at all, which points to a changed page layout.
   */
  arenaStatus: 'known' | 'tba' | 'missing';
}

function toIsoDate(d: string, m: string, y: string): string {
  return `${y}-${m}-${d}`;
}

function padTime(t: string | undefined): string | null {
  if (!t) return null;
  const [h = '', min = ''] = t.split(':');
  return `${h.padStart(2, '0')}:${min}`;
}

/** League page: list of teams (from the team filter) and the internal season id. */
export function parseLeague(payload: string, league: string): LeaguePage {
  const els = elements(parseRows(payload));
  const teams = new Map<number, TeamRef>();
  for (const el of els) {
    const list = el.props.teams;
    if (!Array.isArray(list)) continue;
    for (const t of list) {
      if (t && typeof t.id === 'number' && typeof t.name === 'string') teams.set(t.id, { id: t.id, name: t.name });
    }
  }
  const seasonId = new RegExp(`/game-center/${league}/(?:team|spiel)/[^"?]+\\?saison=(\\d+)`).exec(payload)?.[1] ?? null;
  return { seasonId, teams: [...teams.values()] };
}

/**
 * Game list, one `<li>` keyed by the game id: a team page (the team's whole season) or a
 * league page (with `&spiele=<n>` the whole season of the league).
 */
export function parseSchedule(payload: string): ScheduleRow[] {
  // The page renders the schedule more than once (e.g. compact + full list): dedupe by game id.
  const rows = new Map<string, ScheduleRow>();
  for (const li of elements(parseRows(payload))) {
    if (li.type !== 'li' || !li.key || !GAME_ID.test(li.key) || rows.has(li.key)) continue;
    const inner = elements([li.props.children]);
    const dt = DATE_TIME.exec(textOf(li));
    if (!dt) continue;
    const teams = inner.filter((e) => typeof e.props.name === 'string' && typeof e.props.shortName === 'string');
    const [home, away] = teams;
    if (!home || !away) continue;
    const link = inner.find((e) => typeof e.props.href === 'string' && (e.props.href as string).includes(`/spiel/${li.key}`));
    rows.set(li.key, {
      id: li.key,
      date: toIsoDate(dt[1]!, dt[2]!, dt[3]!),
      time: padTime(dt[4]),
      home: home.props.name as string,
      away: away.props.name as string,
      homeShort: home.props.shortName as string,
      awayShort: away.props.shortName as string,
      path: link ? (link.props.href as string) : null,
    });
  }
  return [...rows.values()];
}

const TBA = /noch nicht bekannt/i;

function cleanArena(text: string): string {
  // Attendance may use a no-break space as thousands separator ("1 146 Zuschauer").
  return text.replace(/\s*·\s*[\d.\s]+Zuschauer\s*$/i, '').trim();
}

/** Game detail page: teams, date/time and arena. */
export function parseGame(payload: string): GameDetail {
  const els = elements(parseRows(payload));
  const result: GameDetail = { home: null, away: null, date: null, time: null, arena: null, arenaStatus: 'missing' };

  // <h1 class="sr-only">Home gegen Away</h1>
  const h1 = els.find((e) => e.type === 'h1' && className(e).includes('sr-only') && Array.isArray(e.props.children));
  if (h1) {
    const parts = (h1.props.children as unknown[]).map(textOf).map((s) => s.trim()).filter(Boolean);
    const i = parts.indexOf('gegen');
    if (i > 0) {
      result.home = parts.slice(0, i).join(' ');
      result.away = parts.slice(i + 1).join(' ');
    }
  }

  // "Spielinformationen": <dt>Label</dt><dd>Value</dd>
  const info = new Map<string, string>();
  for (const parent of els) {
    const kids = Array.isArray(parent.props.children) ? parent.props.children.map(asElement) : [];
    const dt = kids.find((k) => k?.type === 'dt');
    const dd = kids.find((k) => k?.type === 'dd');
    if (dt && dd) info.set(textOf(dt).trim(), textOf(dd).trim());
  }
  const d = DATE_TIME.exec(info.get('Datum') ?? '');
  if (d) result.date = toIsoDate(d[1]!, d[2]!, d[3]!);
  result.time = padTime(/^\d{1,2}:\d{2}/.exec(info.get('Beginn laut Spielplan') ?? '')?.[0]);
  const infoArena = info.get('Arena');
  if (infoArena !== undefined) {
    if (TBA.test(infoArena)) result.arenaStatus = 'tba';
    else if (cleanArena(infoArena)) {
      result.arena = cleanArena(infoArena);
      result.arenaStatus = 'known';
    }
  }

  // Hero eyebrow "U12 · 13.12.2026 · 11:40" (also present for finished games)
  if (!result.date || !result.time) {
    for (const p of els) {
      if (p.type !== 'p' || !className(p).includes('type-eyebrow')) continue;
      const m = DATE_TIME.exec(textOf(p));
      if (!m) continue;
      result.date ??= toIsoDate(m[1]!, m[2]!, m[3]!);
      result.time ??= padTime(m[4]);
      break;
    }
  }

  // Hero arena line "Linz - LINZ AG Eisarena A · 50 Zuschauer" (finished games have no dt/dd Arena)
  if (result.arenaStatus === 'missing') {
    const hero = els.find(
      (e) => e.type === 'p' && className(e).includes('text-meta') && className(e).includes('text-center') && / - /.test(textOf(e)),
    );
    if (hero) {
      result.arena = cleanArena(textOf(hero));
      result.arenaStatus = 'known';
    }
  }
  return result;
}

/** "Innsbruck - TIWAG Arena" -> { city: "Innsbruck", name: "TIWAG Arena" } */
export function splitArena(label: string): { city: string; name: string } {
  const i = label.indexOf(' - ');
  return i > 0 ? { city: label.slice(0, i).trim(), name: label.slice(i + 3).trim() } : { city: label, name: label };
}

export function slugify(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
