import { LEGAL_FORM_TOKENS } from './partner-similar-name';

const FORMS = LEGAL_FORM_TOKENS.map(token => `'${token}'`).join(', ');

// SQL twin of similarNameKey; COLLATE "C" orders tokens by code point like the JS sort.
export function similarNameKeySql(nameSql: string): string {
    return `COALESCE((SELECT string_agg(t, ' ' ORDER BY t COLLATE "C")
        FROM regexp_split_to_table(lower(regexp_replace(${nameSql}, '[^[:alnum:]]+', ' ', 'g')), ' ') AS t
        WHERE t <> '' AND t <> ALL (ARRAY[${FORMS}])), '')`;
}
