import type { Client } from 'pg';
import { SEARCH_KEYED_TABLES, foldKey, type SearchKeyedTable } from 'shared';

interface ColumnInfo {
    column_name: string;
    data_type: string;
    udt_name: string;
    is_nullable: string;
    column_default: string | null;
}

const SAMPLE = 'Щукин Ёлка-Group 7';
let counter = 0;

async function literal(client: Client, column: ColumnInfo): Promise<string> {
    const q = (v: string): string => `'${v.replace(/'/g, "''")}'`;
    switch (column.data_type) {
        case 'character varying':
        case 'text':
        case 'character':
            return q(`v${Date.now()}_${++counter}`);
        case 'integer':
        case 'bigint':
        case 'smallint':
        case 'numeric':
        case 'double precision':
        case 'real':
            return '0';
        case 'boolean':
            return 'false';
        case 'uuid':
            return 'gen_random_uuid()';
        case 'jsonb':
        case 'json':
            return q('{}');
        case 'ARRAY':
            return q('{}');
        case 'USER-DEFINED': {
            const labels = await client.query(
                'SELECT enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = $1 ORDER BY e.enumsortorder LIMIT 1',
                [column.udt_name],
            );
            return q(labels.rows[0].enumlabel);
        }
        default:
            if (column.data_type.startsWith('timestamp') || column.data_type === 'date')
                return 'now()';
            throw new Error(`No sample value for ${column.column_name}: ${column.data_type}`);
    }
}

async function insertRow(
    client: Client,
    table: SearchKeyedTable,
    sources: Record<string, string | null>,
): Promise<number> {
    const keys = new Set(table.keys.map(k => k.column));
    const info = await client.query<ColumnInfo>(
        `SELECT column_name, data_type, udt_name, is_nullable, column_default FROM information_schema.columns
         WHERE table_schema = current_schema() AND table_name = $1`,
        [table.table],
    );
    const names: string[] = [];
    const values: string[] = [];
    for (const col of info.rows) {
        if (keys.has(col.column_name) || col.column_name === 'id') continue;
        if (col.column_name in sources) {
            names.push(`"${col.column_name}"`);
            values.push(
                sources[col.column_name] === null ? 'NULL' : `'${sources[col.column_name]}'`,
            );
        } else if (col.is_nullable === 'NO' && col.column_default === null) {
            names.push(`"${col.column_name}"`);
            values.push(await literal(client, col));
        }
    }
    const res = await client.query<{ id: number }>(
        `INSERT INTO "${table.table}" (${names.join(', ')}) VALUES (${values.join(', ')}) RETURNING id`,
    );
    return res.rows[0].id;
}

async function keysOf(client: Client, table: SearchKeyedTable, id: number): Promise<string[]> {
    const cols = table.keys.map(k => `"${k.column}"`).join(', ');
    const res = await client.query(`SELECT ${cols} FROM "${table.table}" WHERE id = $1`, [id]);
    return table.keys.map(k => res.rows[0][k.column] as string);
}

const expected = (table: SearchKeyedTable, sources: Record<string, string | null>): string[] =>
    table.keys.map(k => foldKey(k.sources.map(s => sources[s] ?? '').join(' ')).trim());

// Every write shape on every keyed table must leave the key equal to the fold of its sources (empty is a failure).
export async function checkSearchKeyInvariant(client: Client): Promise<string[]> {
    const problems: string[] = [];
    // Replica mode skips foreign keys; the key triggers are told to fire there too.
    await client.query('SET session_replication_role = replica');
    try {
        for (const table of SEARCH_KEYED_TABLES) {
            await client.query(
                `ALTER TABLE "${table.table}" ENABLE ALWAYS TRIGGER "${table.table}_search_key"`,
            );
            const sources: Record<string, string | null> = {};
            for (const k of table.keys) for (const s of k.sources) sources[s] = SAMPLE;
            const check = async (what: string, id: number, src: typeof sources): Promise<void> => {
                const got = await keysOf(client, table, id);
                const want = expected(table, src);
                if (got.join('|') !== want.join('|') || got.some(g => !g)) {
                    problems.push(
                        `${table.table} ${what}: ${JSON.stringify(got)} != ${JSON.stringify(want)}`,
                    );
                }
            };

            const id = await insertRow(client, table, sources);
            await check('insert', id, sources);

            const changed = {
                ...sources,
                ...Object.fromEntries(Object.keys(sources).map(s => [s, 'Хлеб shop'])),
            };
            const sets = Object.keys(changed)
                .map(s => `"${s}" = 'Хлеб shop'`)
                .join(', ');
            await client.query(`UPDATE "${table.table}" SET ${sets} WHERE id = $1`, [id]);
            await check('update of the sources', id, changed);

            const tamper = table.keys.map(k => `"${k.column}" = NULL`).join(', ');
            await client.query(`UPDATE "${table.table}" SET ${tamper} WHERE id = $1`, [id]);
            await check('direct write of the key', id, changed);

            const copy = await insertRow(client, table, changed);
            await client.query(`UPDATE "${table.table}" SET ${sets} WHERE id IN ($1, $2)`, [
                id,
                copy,
            ]);
            await check('bulk update', copy, changed);
        }
    } finally {
        await client.query('RESET session_replication_role');
    }
    return problems;
}
