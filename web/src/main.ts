import './style.css';
import type { Dataset } from './types.ts';
import { TBA_ID, renderArenaList, renderFooter, renderGames, renderGamesHead, renderLeagueFilter } from './render.ts';

interface State {
  arena: string | null;
  leagues: Set<string>;
  query: string;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function main() {
  const res = await fetch('./data/games.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Daten konnten nicht geladen werden (HTTP ${res.status}).`);
  const data = (await res.json()) as Dataset;
  // Data is refreshed weekly: drop days that have passed since then.
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Vienna' }).format(new Date());
  data.games = data.games.filter((g) => g.date >= today);

  const allLeagues = data.leagues.map((l) => l.slug);
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get('liga')?.split(',').filter((l) => allLeagues.includes(l));
  const state: State = {
    arena: params.get('arena'),
    leagues: new Set(fromUrl?.length ? fromUrl : allLeagues),
    query: '',
  };
  if (state.arena && state.arena !== TBA_ID && !data.arenas.some((a) => a.id === state.arena)) state.arena = null;

  const search = $<HTMLInputElement>('arena-search');

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.arena) p.set('arena', state.arena);
    if (state.leagues.size !== allLeagues.length) p.set('liga', [...state.leagues].join(','));
    const qs = p.toString();
    history.replaceState(null, '', qs ? `?${qs}` : location.pathname);
  }

  const aside = document.querySelector<HTMLElement>('.arenas')!;
  const toggle = $<HTMLButtonElement>('arena-toggle');
  function setOpen(open: boolean) {
    aside.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  }
  function updateToggle() {
    let text = 'Spielort wählen';
    if (state.arena === TBA_ID) text = 'Spielort noch nicht bekannt';
    else if (state.arena) text = data.arenas.find((a) => a.id === state.arena)?.label ?? text;
    toggle.innerHTML = `<span class="arena-toggle-label">📍 <span></span></span><span class="chev" aria-hidden="true">▾</span>`;
    toggle.querySelector('.arena-toggle-label span')!.textContent = text;
  }
  toggle.addEventListener('click', () => setOpen(!aside.classList.contains('open')));
  setOpen(!state.arena);

  function render() {
    updateToggle();
    renderArenaList($('arena-list'), data, state.leagues, state.arena, state.query, (id) => {
      state.arena = id;
      setOpen(false);
      syncUrl();
      render();
      if (window.matchMedia('(max-width: 800px)').matches) $('games-head').scrollIntoView({ behavior: 'smooth' });
    });
    renderGamesHead($('games-head'), data, state.arena);
    renderLeagueFilter($('league-filter'), data, state.leagues, (slug) => {
      // Click on the only active chip: show all again. Otherwise toggle.
      if (state.leagues.size === 1 && state.leagues.has(slug)) state.leagues = new Set(allLeagues);
      else if (state.leagues.has(slug)) state.leagues.delete(slug);
      else state.leagues.add(slug);
      syncUrl();
      render();
    });
    renderGames($('game-list'), data, state.arena, state.leagues);
  }

  search.addEventListener('input', () => {
    state.query = search.value;
    render();
  });
  renderFooter($('footer'), data);
  render();
}

main().catch((err: Error) => {
  $('game-list').innerHTML = `<p class="empty error">${err.message}</p>`;
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
