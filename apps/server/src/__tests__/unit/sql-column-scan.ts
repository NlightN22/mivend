import type { TableColumns } from './sql-column-entities';

export interface SqlString {
    text: string;
    line: number;
}

const lineAt = (src: string, i: number, base: number): number =>
    base + src.slice(0, i).split('\n').length - 1;

export function extractStrings(src: string, baseLine = 1): SqlString[] {
    const out: SqlString[] = [];
    let i = 0;
    while (i < src.length) {
        const c = src[i];
        if (c === '/' && src[i + 1] === '/') {
            i = src.indexOf('\n', i) < 0 ? src.length : src.indexOf('\n', i);
        } else if (c === '/' && src[i + 1] === '*') {
            const e = src.indexOf('*/', i + 2);
            i = e < 0 ? src.length : e + 2;
        } else if (c === "'" || c === '"' || c === '`') {
            const start = i++;
            let text = '';
            while (i < src.length && src[i] !== c) {
                if (src[i] === '\\') {
                    text += src.slice(i, i + 2);
                    i += 2;
                } else if (c === '`' && src[i] === '$' && src[i + 1] === '{') {
                    let depth = 1;
                    const from = (i += 2);
                    while (i < src.length && depth > 0) {
                        if (src[i] === '{') depth++;
                        else if (src[i] === '}') depth--;
                        i++;
                    }
                    out.push(
                        ...extractStrings(src.slice(from, i - 1), lineAt(src, from, baseLine)),
                    );
                    text += '\u0001';
                } else {
                    if (c !== '`' && src[i] === '\n') break;
                    text += src[i++];
                }
            }
            i++;
            out.push({ text, line: lineAt(src, start, baseLine) });
        } else i++;
    }
    return out;
}

const NOT_ALIAS = new Set(
    'WHERE ON USING SET LEFT RIGHT INNER OUTER FULL CROSS NATURAL JOIN GROUP ORDER LIMIT OFFSET HAVING UNION INTERSECT EXCEPT RETURNING FOR WINDOW SELECT VALUES AND OR AS LATERAL'.split(
        ' ',
    ),
);
const BINDING =
    /\b(?:FROM|JOIN|UPDATE|INTO)\s+"?([A-Za-z_]\w*)"?(?:\s+(?:AS\s+)?"?([A-Za-z_]\w*)"?)?/gi;

export function scanSqlString(
    text: string,
    tables: TableColumns,
): Array<{ table: string; alias: string; column: string }> {
    const bound = new Map<string, Set<string | null>>();
    for (const m of text.matchAll(BINDING)) {
        const after = text[(m.index ?? 0) + m[0].length];
        const table = after === '(' ? '' : m[1];
        const alias = m[2] && !NOT_ALIAS.has(m[2].toUpperCase()) ? m[2] : m[1];
        const names = bound.get(alias) ?? new Set<string | null>();
        names.add(tables.has(table) ? table : null);
        bound.set(alias, names);
    }
    const found: Array<{ table: string; alias: string; column: string }> = [];
    for (const [alias, names] of bound) {
        if (names.has(null)) continue;
        const known = [...names].map(t => tables.get(t as string) as Set<string>);
        const ref = new RegExp(
            `(?<![\\w."$])"?${alias}"?\\.(?:"([A-Za-z_]\\w*)"|([A-Za-z_]\\w*))(?!\\w|\\()`,
            'g',
        );
        for (const r of text.matchAll(ref)) {
            const column = r[1] ?? r[2];
            if (known.every(cols => !cols.has(column))) {
                found.push({ table: [...names].join('|'), alias, column });
            }
        }
    }
    return found;
}
