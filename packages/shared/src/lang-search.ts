import {
    APOSTROPHES,
    ASCII_LOWER,
    ASCII_UPPER,
    CYRILLIC_LOWER,
    CYRILLIC_MULTI,
    CYRILLIC_SINGLE,
    CYRILLIC_UPPER,
    LATIN_DIGRAPHS,
    LATIN_SINGLE_FROM,
    LATIN_SINGLE_TO,
    LAYOUT_CYRILLIC,
    LAYOUT_LATIN,
    SHIFTED_LAYOUT_KEYS,
    MARKERS_FROM,
    MARKERS_TO,
} from './lang-search-tables';

export const MAX_SEARCH_INPUT = 200;

export const MatchRank = { Exact: 0, Prefix: 1, Contains: 2, None: 3 } as const;
export type MatchRankValue = (typeof MatchRank)[keyof typeof MatchRank];

const LOWER_OF = new Map<string, string>();
for (let i = 0; i < ASCII_UPPER.length; i++) LOWER_OF.set(ASCII_UPPER[i], ASCII_LOWER[i]);
for (let i = 0; i < CYRILLIC_UPPER.length; i++) LOWER_OF.set(CYRILLIC_UPPER[i], CYRILLIC_LOWER[i]);

const MULTI = new Map(CYRILLIC_MULTI);
const SINGLE_LATIN = new Map<string, string>();
for (let i = 0; i < LATIN_SINGLE_FROM.length; i++) {
    SINGLE_LATIN.set(LATIN_SINGLE_FROM[i], LATIN_SINGLE_TO[i]);
}
for (let i = 0; i < MARKERS_FROM.length; i++) SINGLE_LATIN.set(MARKERS_FROM[i], MARKERS_TO[i]);

function lowerChars(text: string): string {
    let out = '';
    for (const ch of text) out += LOWER_OF.get(ch) ?? ch;
    return out;
}

function cyrillicToLatin(text: string): string {
    let out = '';
    for (const ch of text) out += MULTI.get(ch) ?? CYRILLIC_SINGLE[ch] ?? ch;
    return out;
}

// Lossy ASCII skeleton of stored values and queries (sh/sch/shch, kh/h/x converge); other runs become one space.
// The SQL twin in lang-search-sql.ts must give the same result.
export function foldKey(text: string): string {
    let s = cyrillicToLatin(lowerChars(text));
    for (const ch of APOSTROPHES) s = s.split(ch).join('');
    for (const [from, to] of LATIN_DIGRAPHS) s = s.split(from).join(to);
    let mapped = '';
    for (const ch of s) mapped += SINGLE_LATIN.get(ch) ?? ch;
    return mapped
        .replace(/[^a-z0-9]+/g, ' ')
        .replace(/([a-z])\1+/g, '$1')
        .trim();
}

const TO_CYRILLIC = new Map<string, string>();
const TO_LATIN = new Map<string, string>();
for (let i = 0; i < LAYOUT_LATIN.length; i++) {
    TO_CYRILLIC.set(LAYOUT_LATIN[i], LAYOUT_CYRILLIC[i]);
    TO_LATIN.set(LAYOUT_CYRILLIC[i], LAYOUT_LATIN[i]);
}

// Letter keys typed with Shift on the Russian layout come out as punctuation.
for (const [shifted, letter] of Object.entries(SHIFTED_LAYOUT_KEYS))
    TO_CYRILLIC.set(shifted, letter);

const HAS_LATIN = /[A-Za-z]/;
const HAS_CYRILLIC = /[Ѐ-ӿ]/;

function swapWord(word: string): string {
    const latin = HAS_LATIN.test(word);
    if (latin === HAS_CYRILLIC.test(word)) return word;
    const table = latin ? TO_CYRILLIC : TO_LATIN;
    let out = '';
    for (const ch of word) out += table.get(lowerChars(ch)) ?? ch;
    return out;
}

// The text re-typed on the other keyboard layout, word by word; a mixed-script word stays as typed.
export function swapLayout(text: string): string {
    return text.split(/(\s+)/).map(swapWord).join('');
}

// At most two folded forms of what the user typed: as typed and as typed on the other layout.
export function searchVariants(query: string): string[] {
    const trimmed = query.slice(0, MAX_SEARCH_INPUT);
    const variants = new Set<string>();
    for (const form of [trimmed, swapLayout(trimmed)]) {
        const key = foldKey(form);
        if (key) variants.add(key);
    }
    return [...variants];
}

// Lower is better; same semantics as the SQL ordering in lang-search-query.ts.
export function rankMatch(key: string, variants: readonly string[]): MatchRankValue {
    let best: MatchRankValue = MatchRank.None;
    for (const v of variants) {
        if (key === v) return MatchRank.Exact;
        if (key.startsWith(v)) best = MatchRank.Prefix;
        else if (key.includes(v) && best > MatchRank.Contains) best = MatchRank.Contains;
    }
    return best;
}
