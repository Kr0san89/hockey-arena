/** Shared data model: written by the scraper, read by the website. */

export interface League {
  slug: string;
  label: string;
}

export interface Arena {
  /** Slug of the label, e.g. "innsbruck-tiwag-arena". */
  id: string;
  city: string;
  name: string;
  /** As shown on eishockey.at, e.g. "Innsbruck - TIWAG Arena". */
  label: string;
}

export interface Game {
  id: string;
  league: string;
  /** Local date in Europe/Vienna, "YYYY-MM-DD". */
  date: string;
  /** Local start time "HH:MM", null if not yet scheduled. */
  time: string | null;
  arenaId: string | null;
  home: string;
  away: string;
  homeShort?: string;
  awayShort?: string;
  url: string;
}

export interface Dataset {
  generatedAt: string;
  season: string;
  leagues: League[];
  arenas: Arena[];
  games: Game[];
}
