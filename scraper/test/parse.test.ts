import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGame, parseLeague, parseTeamPage, slugify, splitArena } from '../src/parse.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('parseLeague', () => {
  it('extracts teams and the internal season id', () => {
    const page = parseLeague(fixture('u12-list.txt'), 'u12');
    expect(page.seasonId).toBe('21582');
    expect(page.teams).toHaveLength(9);
    expect(page.teams).toContainEqual({ id: 344, name: 'HC TIWAG Innsbruck' });
  });
});

describe('parseTeamPage', () => {
  const rows = parseTeamPage(fixture('u12-team-344.txt'));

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
