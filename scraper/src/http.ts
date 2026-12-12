const BASE = 'https://www.eishockey.at';
const USER_AGENT = 'hockey-arena-bot/1.0 (+https://github.com/Kr0san89/hockey-arena)';
const DELAY_MS = 300;
const RETRIES = 3;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let last = 0;
export let requestCount = 0;

/**
 * Fetch the RSC (flight) payload of a page. `_rsc` must be present without a value;
 * a value (`_rsc=abc`) is answered with a redirect.
 */
export async function fetchRsc(path: string): Promise<string> {
  const url = new URL(path, BASE);
  const search = url.search ? `${url.search}&_rsc` : '?_rsc';
  const target = `${url.origin}${url.pathname}${search}`;

  for (let attempt = 1; ; attempt++) {
    const wait = last + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    requestCount++;
    try {
      const res = await fetch(target, { headers: { RSC: '1', 'User-Agent': USER_AGENT }, redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const type = res.headers.get('content-type') ?? '';
      if (!type.includes('text/x-component')) throw new Error(`unexpected content-type "${type}"`);
      return await res.text();
    } catch (err) {
      if (attempt >= RETRIES) throw new Error(`${target}: ${(err as Error).message}`);
      await sleep(1000 * attempt * attempt);
    }
  }
}
