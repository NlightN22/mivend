// Legal-form words that never tell two clients apart; the SQL twin reads this same list.
export const LEGAL_FORM_TOKENS: readonly string[] = [
    'ooo',
    'ao',
    'zao',
    'pao',
    'oao',
    'ip',
    'llc',
    'ltd',
    'inc',
    'ооо',
    'ао',
    'зао',
    'пао',
    'оао',
    'ип',
];

// Lowercase, every non-letter/non-digit is a space, legal forms dropped, tokens sorted. The SQL twin is
// similarNameKeySql in partner-similar-name-sql.ts; this one is the specification the SQL is tested against.
export function similarNameKey(name: string): string {
    return name
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(token => token !== '' && !LEGAL_FORM_TOKENS.includes(token))
        .sort()
        .join(' ');
}
