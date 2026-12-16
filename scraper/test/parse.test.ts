import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGame, parseLeague, parseSchedule, slugify, splitArena } from '../src/parse.ts';
import { arenaLabelExpected, chooseArena, homeTeamListed, playsAbroad } from '../src/venues.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('parseLeague', () => {
  it('extracts teams and the internal season id', () => {
    const page = parseLeague(fixture('u12-list.txt'), 'u12');
    expect(page.seasonId).toBe('21582');
    expect(page.teams).toHaveLength(9);
    expect(page.teams).toContainEqual({ id: 344, name: 'HC TIWAG Innsbruck' });
  });

  it('has no season id when the season has no schedule yet', () => {
    expect(parseLeague(fixture('u13-list-empty.txt'), 'u13')).toEqual({ seasonId: null, teams: [] });
  });
});

describe('parseSchedule', () => {
  const rows = parseSchedule(fixture('u12-team-344.txt'));

  it('lists the whole season of the team', () => {
    expect(rows).toHaveLength(24);
    expect(new Set(rows.map((r) => r.id)).size).toBe(24);
  });

  it('reads date, time, teams and detail link of an upcoming game', () => {
    expect(rows.find((r) => r.id === '6c77ec8a-b205-45ae-b874-89a343c24c36')).toMatchObject({
      date: '2026-12-19',
      time: '16:40',
      home: 'HC TIWAG Innsbruck',
      homeShort: 'HCI',
    });
    expect(rows.find((r) => r.id === '5501bd17-ecba-4405-b3f4-94a48742ab5d')).toMatchObject({
      date: '2026-12-13',
      home: 'HC TIWAG Innsbruck',
      away: 'EC iDM VSV',
      awayShort: 'VSV',
      path: '/game-center/u12/spiel/5501bd17-ecba-4405-b3f4-94a48742ab5d?saison=21582',
    });
  });

  it('reads the whole season from a league page with &spiele= (ÖEL West has empty team pages)', () => {
    const list = parseSchedule(fixture('oeel-list-all.txt'));
    expect(list).toHaveLength(119);
    expect(new Set(list.map((r) => r.home)).size).toBe(12);
    expect(list.find((r) => r.id === '03483e90-fa75-4488-8779-02ab9cfde7e2')).toEqual({
      id: '03483e90-fa75-4488-8779-02ab9cfde7e2',
      date: '2026-12-19',
      time: '19:30',
      home: 'Dornbirner Eishockey Club',
      away: 'SC Samina Hohenems',
      homeShort: 'DEC',
      awayShort: 'SCH',
      path: null,
    });
  });

  it('reads ICE Hockey League games (ids like "icehl-8369")', () => {
    const ice = parseSchedule(fixture('ice-team-6.txt'));
    expect(ice).toHaveLength(52);
    expect(ice.find((r) => r.id === 'icehl-8369')).toEqual({
      id: 'icehl-8369',
      date: '2026-12-18',
      time: '19:15',
      home: 'HC TIWAG Innsbruck - Die Haie',
      away: 'EC-KAC',
      homeShort: 'HCI',
      awayShort: 'KAC',
      path: '/game-center/ice/spiel/icehl-8369?saison=2026',
    });
  });
});

describe('parseGame', () => {
  it('reads an upcoming game', () => {
    expect(parseGame(fixture('u12-game-upcoming.txt'))).toEqual({
      home: 'HC TIWAG Innsbruck',
      away: 'EC iDM VSV',
      date: '2026-12-13',
      time: '11:40',
      arena: 'Innsbruck - TIWAG Arena',
      arenaStatus: 'known',
    });
  });

  it('reads a finished game and strips the attendance', () => {
    expect(parseGame(fixture('u12-game-played.txt'))).toEqual({
      home: 'Black Wings Linz',
      away: 'EC Red Bull Salzburg',
      date: '2026-12-08',
      time: '11:15',
      arena: 'Linz - LINZ AG Eisarena A',
      arenaStatus: 'known',
    });
  });

  it('strips an attendance with a no-break space as thousands separator', () => {
    expect(parseGame(fixture('alps-game-played.txt'))).toMatchObject({
      home: 'Adler Stadtwerke Kitzbühel',
      arena: 'Sportpark - Kitzbühel',
      arenaStatus: 'known',
    });
  });

  it('reads an ICE game page', () => {
    expect(parseGame(fixture('ice-game-upcoming.txt'))).toEqual({
      home: 'HC TIWAG Innsbruck - Die Haie',
      away: 'EC-KAC',
      date: '2026-12-18',
      time: '19:15',
      arena: 'TIWAG Arena',
      arenaStatus: 'known',
    });
  });

  it('marks a game whose arena is not announced yet', () => {
    expect(parseGame(fixture('u12-game-tba.txt'))).toMatchObject({
      date: '2027-02-20',
      time: null,
      arena: null,
      arenaStatus: 'tba',
    });
  });
});

describe('arena helpers', () => {
  it('splits and slugifies labels', () => {
    expect(splitArena('Graz - Merkur Eisstadion (Halle A)')).toEqual({ city: 'Graz', name: 'Merkur Eisstadion (Halle A)' });
    expect(slugify('St. Pölten - Eissportzentrum NÖ')).toBe('st-polten-eissportzentrum-no');
  });
});

describe('venues', () => {
  it('maps senior-league arena names to the youth-league label', () => {
    expect(chooseArena('ice', 'HC TIWAG Innsbruck - Die Haie', { arena: 'TIWAG Arena', arenaStatus: 'known' })).toEqual({
      arena: 'Innsbruck - TIWAG Arena',
      arenaStatus: 'known',
    });
    expect(chooseArena('alps', 'Adler Stadtwerke Kitzbühel', { arena: 'Sportpark - Kitzbühel', arenaStatus: 'known' }).arena).toBe(
      'Kitzbühel - Sportpark',
    );
  });

  it("falls back to the home team's arena in senior leagues only", () => {
    expect(chooseArena('alps', 'EK Die Zeller Eisbären', { arena: null, arenaStatus: 'tba' })).toEqual({
      arena: 'Zell am See - Hockey Arena',
      arenaStatus: 'known',
    });
    expect(chooseArena('u12', 'EK Die Zeller Eisbären', { arena: null, arenaStatus: 'tba' })).toEqual({ arena: null, arenaStatus: 'tba' });
  });

  it('flags arena labels that need an alias or a home-arena entry', () => {
    expect(arenaLabelExpected('alps', 'Zell am See - Hockey Arena')).toBe(true);
    expect(arenaLabelExpected('alps', 'Hockey Arena - Zell am See')).toBe(false);
    expect(arenaLabelExpected('ice', 'TIWAG Arena')).toBe(false);
    expect(arenaLabelExpected('u12', 'Innsbruck - TIWAG Arena')).toBe(true);
    expect(arenaLabelExpected('u12', 'TIWAG Arena')).toBe(false);
  });

  it('knows which senior teams play abroad', () => {
    expect(playsAbroad('ice', 'HCB Südtirol Alperia')).toBe(true);
    expect(playsAbroad('ice', 'EC-KAC')).toBe(false);
    expect(playsAbroad('u12', 'HCB Südtirol Alperia')).toBe(false);
    expect(homeTeamListed('ice', 'New Team')).toBe(false);
    expect(homeTeamListed('u12', 'New Team')).toBe(true);
  });
});
