const TZ = 'Europe/Vienna';

/** Today's date in Austria as "YYYY-MM-DD". */
export function todayInVienna(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(now);
}

/** Season label as used by eishockey.at, e.g. "2026-27". A new season starts on 1 July. */
export function currentSeason(now = new Date()): string {
  const [y, m] = todayInVienna(now).split('-').map(Number) as [number, number];
  const start = m >= 7 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}
