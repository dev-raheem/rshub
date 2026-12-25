/**
 * Pure helpers that turn free-text search input into safe full-text-search building blocks.
 * The produced strings are always passed to Postgres as bound parameters (never concatenated into SQL);
 * tokens are restricted to letters, combining marks and digits, so they cannot carry tsquery operators.
 */

const WORD_RE = /[\p{L}\p{M}\p{N}]+/gu;
const MAX_TOKENS = 10;
const MAX_TOKEN_LEN = 60;

export interface ParsedSearch {
  /** trimmed, whitespace-collapsed input handed to websearch_to_tsquery / pg_trgm */
  text: string;
  /** 'simple'-config prefix query, e.g. `'iph':* & '15':*` (null when no positive words) */
  prefixQuery: string | null;
  /** positive (non-negated) words, lower-cased, in input order — used for "did you mean" */
  words: string[];
}

function words(s: string): string[] {
  return s.toLowerCase().match(WORD_RE) ?? [];
}

/**
 * Normalises the raw `q` parameter. Returns null when it contains no searchable word characters
 * (e.g. "", "   ", "!!!"), in which case the request is treated as a plain listing.
 */
export function parseSearch(raw: string | null | undefined): ParsedSearch | null {
  if (!raw) return null;
  const text = raw.normalize('NFKC').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!text || words(text).length === 0) return null;
  const prefixQuery = buildPrefixTsQuery(text);
  const positive: string[] = [];
  for (const raw of text.replace(/["\u201C\u201D]/g, ' ').split(' ')) {
    if (!raw || raw.toLowerCase() === 'or' || (raw.startsWith('-') && raw.length > 1)) continue;
    for (const w of words(raw)) if (!positive.includes(w)) positive.push(w.slice(0, MAX_TOKEN_LEN));
  }
  return { text, prefixQuery, words: positive.slice(0, MAX_TOKENS) };
}

/**
 * Websearch-style input → prefix tsquery for the 'simple' configuration:
 *  - every word becomes a prefix term (`iph` → `'iph':*`) so partial words match while typing
 *  - `-word` excludes (`!'word'`), `or` separates alternatives, quotes are treated as plain words
 * Returns null when there is no positive word (e.g. only exclusions).
 */
export function buildPrefixTsQuery(text: string): string | null {
  const groups: { pos: string[]; neg: string[] }[] = [{ pos: [], neg: [] }];
  let count = 0;
  for (const raw of text.replace(/["\u201C\u201D]/g, ' ').split(/\s+/)) {
    if (!raw) continue;
    const g = groups[groups.length - 1]!;
    if (raw.toLowerCase() === 'or') {
      if (g.pos.length || g.neg.length) groups.push({ pos: [], neg: [] });
      continue;
    }
    const negated = raw.startsWith('-') && raw.length > 1;
    for (const w of words(negated ? raw.slice(1) : raw)) {
      if (count >= MAX_TOKENS) break;
      const token = w.slice(0, MAX_TOKEN_LEN);
      const list = negated ? g.neg : g.pos;
      if (!list.includes(token)) {
        list.push(token);
        count += 1;
      }
    }
  }
  const parts = groups
    .filter((g) => g.pos.length > 0)
    .map((g) => [...g.pos.map((w) => `'${w}':*`), ...g.neg.map((w) => `!'${w}'`)].join(' & '));
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : parts.map((p) => `(${p})`).join(' | ');
}

/** Escape LIKE/ILIKE wildcards so user input is matched literally (default escape char is backslash). */
export function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Builds the "did you mean" string from per-word corrections. Returns null if nothing changed.
 * @param corrections map of original word → best vocabulary match (or null when none)
 */
export function applyCorrections(original: string[], corrections: Map<string, string | null>): string | null {
  let changed = false;
  const out = original.map((w) => {
    const c = corrections.get(w);
    if (c && c !== w) {
      changed = true;
      return c;
    }
    return w;
  });
  return changed ? out.join(' ') : null;
}
