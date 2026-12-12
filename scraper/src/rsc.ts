/**
 * Minimal reader for Next.js React Server Components ("flight") payloads.
 *
 * A payload is a sequence of rows `<hexId>:<value>`:
 *   - `T<hexByteLength>,<text>`: a text chunk. It is length-prefixed and is NOT
 *     terminated by a newline, so the next row can start right after it.
 *   - `I[…]`, `HL[…]`, …: module imports and hints (a tag letter, then up to the newline).
 *   - anything else: JSON up to the newline. React elements are `["$", type, key, props]`.
 *
 * Row ids and client-component ids change with every deploy, so callers never use
 * them: they walk the element trees and look at tags, keys, props and text.
 */

export interface RscElement {
  type: string;
  key: string | null;
  props: Record<string, unknown>;
}

const NEWLINE = 0x0a;
const COLON = 0x3a;
const COMMA = 0x2c;

/** Parse all JSON rows of a payload. Text, import and hint rows are skipped. */
export function parseRows(payload: string): unknown[] {
  const buf = Buffer.from(payload, 'utf8');
  const rows: unknown[] = [];
  let pos = 0;
  while (pos < buf.length) {
    const colon = buf.indexOf(COLON, pos);
    if (colon < 0) break;
    const id = buf.toString('latin1', pos, colon);
    if (!/^[0-9a-f]*$/.test(id)) {
      // Out of sync (should not happen): skip to the next line.
      const nl = buf.indexOf(NEWLINE, pos);
      pos = nl < 0 ? buf.length : nl + 1;
      continue;
    }
    pos = colon + 1;
    const tag = buf[pos];
    if (tag === 0x54 /* T */) {
      const comma = buf.indexOf(COMMA, pos);
      const len = parseInt(buf.toString('latin1', pos + 1, comma), 16);
      pos = comma + 1 + len;
      continue;
    }
    let nl = buf.indexOf(NEWLINE, pos);
    if (nl < 0) nl = buf.length;
    const body = buf.toString('utf8', pos, nl);
    pos = nl + 1;
    if (!/^[[{"\d-]|^(true|false|null)$/.test(body)) continue; // I[…], HL[…], E{…}, …
    try {
      rows.push(JSON.parse(body));
    } catch {
      // Not JSON after all; ignore.
    }
  }
  return rows;
}

export function asElement(node: unknown): RscElement | null {
  if (!Array.isArray(node) || node.length !== 4 || node[0] !== '$' || typeof node[1] !== 'string') return null;
  const props = node[3];
  if (props === null || typeof props !== 'object' || Array.isArray(props)) return null;
  return { type: node[1], key: typeof node[2] === 'string' ? node[2] : null, props: props as Record<string, unknown> };
}

/** Depth-first list of all React elements in the given trees (including elements nested in props). */
export function elements(roots: unknown[]): RscElement[] {
  const out: RscElement[] = [];
  const stack: unknown[] = [...roots].reverse();
  while (stack.length) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') continue;
    const el = asElement(node);
    if (el) {
      out.push(el);
      stack.push(...Object.values(el.props).reverse());
    } else if (Array.isArray(node)) {
      for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
    } else {
      stack.push(...Object.values(node).reverse());
    }
  }
  return out;
}

function isRscElement(node: object): node is RscElement {
  return !Array.isArray(node) && 'type' in node && 'props' in node;
}

/** Visible text of a node (raw flight value or RscElement). `$…` reference strings are ignored. */
export function textOf(node: unknown): string {
  if (typeof node === 'string') return node.startsWith('$') ? '' : node;
  if (typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  const el = isRscElement(node) ? node : asElement(node);
  if (el) return textOf(el.props.children);
  if (Array.isArray(node)) return node.map(textOf).join('');
  return '';
}

export function className(el: RscElement): string {
  return typeof el.props.className === 'string' ? el.props.className : '';
}
