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
    MARKERS_FROM,
    MARKERS_TO,
} from './lang-search-tables';

export const FOLD_KEY_FUNCTION = 'mivend_fold_key';

const lit = (s: string): string => `'${s.replace(/'/g, "''")}'`;

function foldKeyExpression(arg: string): string {
    let e = `translate(${arg}, ${lit(ASCII_UPPER + CYRILLIC_UPPER)}, ${lit(ASCII_LOWER + CYRILLIC_LOWER)})`;
    for (const [from, to] of CYRILLIC_MULTI) e = `replace(${e}, ${lit(from)}, ${lit(to)})`;
    const kept = Object.entries(CYRILLIC_SINGLE).filter(([, to]) => to !== '');
    const dropped = Object.entries(CYRILLIC_SINGLE).filter(([, to]) => to === '');
    const from = [...kept, ...dropped].map(([c]) => c).join('');
    const to = kept.map(([, t]) => t).join('');
    e = `translate(${e}, ${lit(from)}, ${lit(to)})`;
    e = `translate(${e}, ${lit(APOSTROPHES)}, '')`;
    for (const [a, b] of LATIN_DIGRAPHS) e = `replace(${e}, ${lit(a)}, ${lit(b)})`;
    e = `translate(${e}, ${lit(LATIN_SINGLE_FROM + MARKERS_FROM)}, ${lit(LATIN_SINGLE_TO + MARKERS_TO)})`;
    e = `regexp_replace(${e}, '[^a-z0-9]+', ' ', 'g')`;
    return `btrim(regexp_replace(${e}, '([a-z])\\1+', '\\1', 'g'))`;
}

// SQL twin of foldKey (parity is asserted on a real database); CREATE OR REPLACE makes it rerunnable.
export const FOLD_KEY_FUNCTION_SQL = `CREATE OR REPLACE FUNCTION ${FOLD_KEY_FUNCTION}(input text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $fold$ SELECT ${foldKeyExpression('input')} $fold$`;

export interface SearchKeyColumn {
    column: string;
    sources: readonly string[];
    // Defaults to text; Vendure custom fields on translations are varchar(255), always long enough for a fold.
    sqlType?: string;
}
export interface SearchKeyedTable {
    table: string;
    keys: readonly SearchKeyColumn[];
}

// Every lookup entity that carries a folded key; the database trigger is the only writer of the key.
export const SEARCH_KEYED_TABLES: readonly SearchKeyedTable[] = [
    {
        table: 'counterparty',
        keys: [
            { column: 'searchKey', sources: ['shortName', 'legalName', 'inn'] },
            { column: 'groupSearchKey', sources: ['erpGroupLabel'] },
        ],
    },
    { table: 'trading_point', keys: [{ column: 'searchKey', sources: ['name'] }] },
    { table: 'contract', keys: [{ column: 'searchKey', sources: ['name'] }] },
    { table: 'erp_user', keys: [{ column: 'searchKey', sources: ['fullName'] }] },
    { table: 'organization_requisites', keys: [{ column: 'searchKey', sources: ['legalName'] }] },
    { table: 'manufacturer', keys: [{ column: 'searchKey', sources: ['name'] }] },
    // The Product custom field `searchKey` (localeString) lives in this column.
    {
        table: 'product_translation',
        keys: [{ column: 'customFieldsSearchkey', sources: ['name'], sqlType: 'varchar(255)' }],
    },
];

const keyExpr = (key: SearchKeyColumn, row: string): string =>
    `${FOLD_KEY_FUNCTION}(concat_ws(' ', ${key.sources.map(s => `${row}"${s}"`).join(', ')}))`;

export function searchKeyColumnSql(t: SearchKeyedTable): string[] {
    return t.keys.map(
        k =>
            `ALTER TABLE "${t.table}" ADD COLUMN IF NOT EXISTS "${k.column}" ${k.sqlType ?? 'text'}`,
    );
}

export function searchKeyTriggerSql(t: SearchKeyedTable): string[] {
    const fn = `${t.table}_search_key_fn`;
    const assignments = t.keys.map(k => `NEW."${k.column}" := ${keyExpr(k, 'NEW.')};`).join(' ');
    const watched = [...new Set(t.keys.flatMap(k => [...k.sources, k.column]))];
    const sources = watched.map(s => `"${s}"`).join(', ');
    return [
        `CREATE OR REPLACE FUNCTION "${fn}"() RETURNS trigger LANGUAGE plpgsql AS $t$ BEGIN ${assignments} RETURN NEW; END $t$`,
        `DROP TRIGGER IF EXISTS "${t.table}_search_key" ON "${t.table}"`,
        `CREATE TRIGGER "${t.table}_search_key" BEFORE INSERT OR UPDATE OF ${sources} ON "${t.table}" FOR EACH ROW EXECUTE FUNCTION "${fn}"()`,
    ];
}

// One bounded batch; callers repeat until it touches no row.
export function searchKeyBackfillBatchSql(t: SearchKeyedTable, batch: number): string {
    const sets = t.keys.map(k => `"${k.column}" = ${keyExpr(k, '')}`).join(', ');
    const missing = t.keys.map(k => `"${k.column}" IS NULL`).join(' OR ');
    return `UPDATE "${t.table}" SET ${sets} WHERE "id" IN (SELECT "id" FROM "${t.table}" WHERE ${missing} ORDER BY "id" LIMIT ${Math.trunc(batch)})`;
}

export interface SearchKeyIndex {
    name: string;
    table: string;
    sql: string;
}

export function searchKeyIndexes(t: SearchKeyedTable): SearchKeyIndex[] {
    return t.keys.flatMap(k => {
        const base = `IDX_${t.table}_${k.column.toLowerCase()}`;
        return [
            {
                name: `${base}_prefix`,
                table: t.table,
                sql: `CREATE INDEX CONCURRENTLY "${base}_prefix" ON "${t.table}" ("${k.column}" text_pattern_ops)`,
            },
            {
                name: `${base}_trgm`,
                table: t.table,
                sql: `CREATE INDEX CONCURRENTLY "${base}_trgm" ON "${t.table}" USING gin ("${k.column}" gin_trgm_ops)`,
            },
        ];
    });
}

export const SEARCH_KEY_INDEX_NAMES: readonly string[] = SEARCH_KEYED_TABLES.flatMap(
    searchKeyIndexes,
).map(i => i.name);
