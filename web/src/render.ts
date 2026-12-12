import type { Arena, Dataset, Game } from './types.ts';

/** Pseudo arena id for games whose venue is not announced yet. */
export const TBA_ID = 'noch-offen';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const dayFmt = new Intl.DateTimeFormat('de-AT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const standFmt = new Intl.DateTimeFormat('de-AT', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Vienna' });

function localDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

function relativeDay(iso: string): string | null {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((localDate(iso).getTime() - today.getTime()) / 86_400_000);
  return diff === 0 ? 'Heute' : diff === 1 ? 'Morgen' : null;
}

function leagueLabel(data: Dataset, slug: string): string {
  return data.leagues.find((l) => l.slug === slug)?.label ?? slug.toUpperCase();
}

function gamesFor(data: Dataset, arenaId: string | null, leagues: Set<string>): Game[] {
  const id = arenaId === TBA_ID ? null : arenaId;
  return data.games.filter((g) => g.arenaId === id && leagues.has(g.league));
}

export function renderArenaList(
  el: HTMLElement,
  data: Dataset,
  leagues: Set<string>,
  selected: string | null,
  query: string,
  onSelect: (id: string) => void,
) {
  const q = query.trim().toLowerCase();
  const count = new Map<string | null, number>();
  for (const g of data.games) if (leagues.has(g.league)) count.set(g.arenaId, (count.get(g.arenaId) ?? 0) + 1);

  const byCity = new Map<string, Arena[]>();
  for (const a of data.arenas) {
    if (q && !a.label.toLowerCase().includes(q)) continue;
    byCity.set(a.city, [...(byCity.get(a.city) ?? []), a]);
  }

  const item = (id: string, label: string, n: number) =>
    `<button type="button" class="arena${id === selected ? ' active' : ''}${n === 0 ? ' none' : ''}" data-id="${esc(id)}" aria-pressed="${id === selected}">
       <span>${esc(label)}</span><span class="count" aria-label="${n} Spiele">${n}</span>
     </button>`;

  let html = '';
  for (const city of [...byCity.keys()].sort((a, b) => a.localeCompare(b, 'de'))) {
    html += `<div class="city"><h3>${esc(city)}</h3>${byCity
      .get(city)!
      .map((a) => item(a.id, a.name, count.get(a.id) ?? 0))
      .join('')}</div>`;
  }
  const tba = count.get(null) ?? 0;
  if (tba && (!q || 'noch offen nicht bekannt'.includes(q))) {
    html += `<div class="city"><h3>Ohne Spielort</h3>${item(TBA_ID, 'Spielort noch nicht bekannt', tba)}</div>`;
  }
  el.innerHTML = html || '<p class="empty">Kein Spielort gefunden.</p>';
  el.querySelectorAll<HTMLButtonElement>('button.arena').forEach((b) => b.addEventListener('click', () => onSelect(b.dataset.id!)));
}

export function renderGamesHead(el: HTMLElement, data: Dataset, arenaId: string | null) {
  if (!arenaId) {
    el.innerHTML = `<h2>Spielort wählen</h2><p class="muted">Wähle links eine Halle, um die nächsten Spiele dort zu sehen.</p>`;
    return;
  }
  if (arenaId === TBA_ID) {
    el.innerHTML = `<h2>Spielort noch nicht bekannt</h2><p class="muted">Diese Spiele sind angesetzt, Halle und Uhrzeit wurden aber noch nicht veröffentlicht. Die Daten werden wöchentlich aktualisiert.</p>`;
    return;
  }
  const a = data.arenas.find((x) => x.id === arenaId);
  el.innerHTML = a ? `<p class="eyebrow">${esc(a.city)}</p><h2>${esc(a.name)}</h2>` : '';
}

export function renderLeagueFilter(el: HTMLElement, data: Dataset, active: Set<string>, onToggle: (slug: string) => void) {
  el.innerHTML = data.leagues
    .map(
      (l) =>
        `<button type="button" class="chip league-${esc(l.slug)}${active.has(l.slug) ? ' on' : ''}" data-slug="${esc(l.slug)}" aria-pressed="${active.has(l.slug)}">${esc(l.label)}</button>`,
    )
    .join('');
  el.querySelectorAll<HTMLButtonElement>('button.chip').forEach((b) => b.addEventListener('click', () => onToggle(b.dataset.slug!)));
}

export function renderGames(el: HTMLElement, data: Dataset, arenaId: string | null, leagues: Set<string>) {
  if (!arenaId) {
    el.innerHTML = '';
    return;
  }
  const games = gamesFor(data, arenaId, leagues);
  if (!games.length) {
    el.innerHTML = '<p class="empty">Keine kommenden Spiele für die gewählten Kategorien.</p>';
    return;
  }
  const byDay = new Map<string, Game[]>();
  for (const g of games) byDay.set(g.date, [...(byDay.get(g.date) ?? []), g]);

  el.innerHTML = [...byDay]
    .map(([day, list]) => {
      const rel = relativeDay(day);
      return `<section class="day">
        <h3>${rel ? `<span class="rel">${rel}</span> · ` : ''}${esc(dayFmt.format(localDate(day)))}</h3>
        <ul>${list
          .map(
            (g) => `<li class="game">
              <span class="time">${g.time ?? '–:–'}</span>
              <span class="badge league-${esc(g.league)}">${esc(leagueLabel(data, g.league))}</span>
              <span class="teams"><span class="home">${esc(g.home)}</span><span class="vs">–</span><span class="away">${esc(g.away)}</span></span>
              <a class="details" href="${esc(g.url)}" target="_blank" rel="noopener" aria-label="Spieldetails ${esc(g.home)} gegen ${esc(g.away)} auf eishockey.at">Details ↗</a>
            </li>`,
          )
          .join('')}</ul>
      </section>`;
    })
    .join('');
}

export function renderFooter(el: HTMLElement, data: Dataset) {
  el.innerHTML = `Stand: ${esc(standFmt.format(new Date(data.generatedAt)))} · Saison ${esc(data.season)} · ${data.games.length} kommende Spiele ·
    Daten: <a href="https://www.eishockey.at/game-center" target="_blank" rel="noopener">eishockey.at Game Center</a> (wöchentlich aktualisiert, ohne Gewähr)`;
}
