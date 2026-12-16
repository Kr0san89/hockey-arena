/**
 * Hand-kept venue data for the senior leagues.
 *
 * Arena labels use the youth-league form "City - Name" so that a senior game lands in the same
 * arena as the youth games there. Teams of a league in HOME_ARENA:
 *   - "City - Name": the home arena, used when the game page shows none (Alps: nearly always).
 *   - null: the team plays abroad; its home games are left out (the site is about Austria).
 * A team missing from its league's table is reported by the scraper; add it here.
 */
import type { GameDetail } from './parse.ts';

export const HOME_ARENA: Record<string, Record<string, string | null>> = {
  ice: {
    'EC iDM Wärmepumpen VSV': 'Villach - Stadthalle',
    'EC Red Bull Salzburg': 'Salzburg - Volksgarten Eisarena',
    'EC-KAC': 'Klagenfurt - Heidi Horten Arena',
    'HC TIWAG Innsbruck - Die Haie': 'Innsbruck - TIWAG Arena',
    'Moser Medical Graz99ers': 'Graz - Merkur Eisstadion (Halle A)',
    'Pioneers Vorarlberg': 'Feldkirch - Vorarlberghalle',
    'Steinbach Black Wings Linz': 'Linz - LINZ AG Eisarena A',
    'Vienna Capitals': 'Wien - neuro.io arena Haupthalle',
    'FTC-Telekom': null,
    'HC Falkensteiner Pustertal': null,
    'HCB Südtirol Alperia': null,
    'Hydro Fehervar AV 19': null,
    'Milano HC': null,
    'Olimpija Ljubljana': null,
  },
  alps: {
    'Adler Stadtwerke Kitzbühel': 'Kitzbühel - Sportpark',
    'EC-KAC Future Team': 'Klagenfurt - Heidi Horten Arena',
    'EK Die Zeller Eisbären': 'Zell am See - Hockey Arena',
    'Red Bull Hockey Juniors': 'Salzburg - Volksgarten Eisarena',
    'HC Gherdeina valgardena.it': null,
    'HC Meran/o Pircher': null,
    'HC Migross Asiago': null,
    'HD Jesenice': null,
    'Hockey Unterland Cavaliers': null,
    'KHL Sisak': null,
    'Rittner Buam SkyAlps': null,
    'Sportivi Ghiaccio Cortina': null,
    'Wipptal Broncos Weihenstephan': null,
  },
  oeel: {
    'ASKÖ Grizzlies Linz': 'Linz - LINZ AG Eisarena A',
    'ATSE Graz - Eishockey': 'Graz - Merkur Eisstadion (Halle A)',
    'KSV Kängurus': 'Kapfenberg - Stadthalle',
    'UEHV CAM4DENT Sharks Gmunden': 'Gmunden - Eishalle',
    'Wiener Eislauf-Verein': 'Wien - Heumarkt Eislaufplatz',
    'Dornbirner Eishockey Club': 'Dornbirn - Messestadion',
    'EHC Kundl': 'Kundl - Eisarena',
    'EHC Lustenau': 'Lustenau - Rheinhalle',
    'HC Kufstein': 'Kufstein - Eisarena',
    'SC Samina Hohenems': 'Hohenems - Eisstadion',
    'WSG Swarovski Wattens - Penguins': 'Wattens - Alpenstadion',
    'HDK Maribor': null,
  },
};

/** Arena names as the senior leagues show them -> youth-league label. */
export const ARENA_ALIASES: Record<string, string> = {
  // ICE Hockey League
  'Villacher Stadthalle': 'Villach - Stadthalle',
  'Eisarena Salzburg': 'Salzburg - Volksgarten Eisarena',
  'Heidi Horten Arena': 'Klagenfurt - Heidi Horten Arena',
  'TIWAG Arena': 'Innsbruck - TIWAG Arena',
  'Merkur Eisstadion': 'Graz - Merkur Eisstadion (Halle A)',
  Vorarlberghalle: 'Feldkirch - Vorarlberghalle',
  'Linz AG Eisarena': 'Linz - LINZ AG Eisarena A',
  'neuro.io arena': 'Wien - neuro.io arena Haupthalle',
  // Alps Hockey League ("Name - City")
  'Sportpark - Kitzbühel': 'Kitzbühel - Sportpark',
};

export function canonicalArena(label: string): string {
  return ARENA_ALIASES[label] ?? label;
}

/** True if the home team of this league plays abroad (its games are left out). */
export function playsAbroad(league: string, home: string): boolean {
  return HOME_ARENA[league]?.[home] === null;
}

export interface ArenaChoice {
  arena: string | null;
  arenaStatus: GameDetail['arenaStatus'];
}

/**
 * Arena of a game: the game page's arena (normalised), else for senior leagues the home
 * team's arena. Call playsAbroad() first; this does not filter.
 */
export function chooseArena(league: string, home: string, detail: Pick<GameDetail, 'arena' | 'arenaStatus'>): ArenaChoice {
  if (detail.arena) return { arena: canonicalArena(detail.arena), arenaStatus: 'known' };
  const homeArena = HOME_ARENA[league]?.[home];
  if (homeArena) return { arena: homeArena, arenaStatus: 'known' };
  return { arena: null, arenaStatus: detail.arenaStatus };
}

/**
 * False if an arena label needs a look: in senior leagues every arena must be one of the
 * league's home arenas (anything else is an unknown name, a reversed "Name - City" label or a
 * neutral venue); elsewhere it must have the "City - Name" form.
 */
export function arenaLabelExpected(league: string, label: string): boolean {
  const table = HOME_ARENA[league];
  return table ? Object.values(table).includes(label) : label.includes(' - ');
}

/** False for a senior-league team that HOME_ARENA does not list yet (it needs an entry). */
export function homeTeamListed(league: string, home: string): boolean {
  const table = HOME_ARENA[league];
  return !table || home in table;
}
