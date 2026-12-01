import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn, type Repository } from 'typeorm';

import { applyListFilter, type ListFilter, type ListQueryConfig } from '../../list-filter-engine';
import { foldKey } from '../../lang-search';
import {
    FOLD_KEY_FUNCTION_SQL,
    searchKeyBackfillBatchSql,
    searchKeyColumnSql,
    searchKeyIndexes,
    searchKeyTriggerSql,
    type SearchKeyedTable,
} from '../../lang-search-sql';
import { applySuggest } from '../../list-suggest';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from '../../testing/postgres-test-schema';

@Entity('counterparty_group_erp')
class TestGroup {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) erpId!: string;
    @Column({ type: 'varchar', nullable: true }) parentId!: string | null;
}

@Entity('lang_row')
class LangRow {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', nullable: true }) name!: string | null;
    @Column({ type: 'varchar', nullable: true }) manager!: string | null;
    @Column({ type: 'int', nullable: true }) branch!: number | null;
}

const TABLE: SearchKeyedTable = {
    table: 'lang_row',
    keys: [{ column: 'searchKey', sources: ['name'] }],
};

const { schema, extra } = testSchemaOptions('lang_search');
let dataSource: DataSource;

const rows = (): Repository<LangRow> => dataSource.getRepository(LangRow);

async function keyOf(name: string): Promise<string> {
    const res = await dataSource.query('SELECT "searchKey" AS k FROM lang_row WHERE name = $1', [
        name,
    ]);
    return res[0].k as string;
}

async function names(prefix: string, extraSpec = {}): Promise<string[]> {
    const qb = dataSource.getRepository(LangRow).createQueryBuilder('x');
    applySuggest(qb, { valueSql: 'x."name"', searchKeySql: 'x."searchKey"', ...extraSpec }, prefix);
    return (await qb.limit(10).getRawMany<{ value: string }>()).map(r => r.value);
}

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [LangRow, TestGroup],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource
        .query('CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA public')
        .catch(() => undefined);
    await dataSource.query(FOLD_KEY_FUNCTION_SQL);
    for (const sql of searchKeyColumnSql(TABLE)) await dataSource.query(sql);
    for (const sql of searchKeyTriggerSql(TABLE)) await dataSource.query(sql);
    for (const index of searchKeyIndexes(TABLE)) {
        await dataSource.query(index.sql.replace('CONCURRENTLY ', ''));
    }
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await dataSource.query('DELETE FROM lang_row');
});

describe('the SQL fold twin (real Postgres)', () => {
    const inputs = [
        'Привет',
        'ghbdtn',
        'Ёлка',
        'ЁЛКА',
        'shchukin',
        'Щукин',
        'Юрий',
        'iurii',
        'Хлеб',
        'xleb',
        'Объект',
        "ob'ekt",
        'Komponent M',
        'Компонент-М',
        '7707083893',
        'AB-123',
        '100%',
        'a_b',
        'Мария',
        'Цемент',
        'tsement',
        'Чайка',
        'Жуков',
        'zhukov',
        'ЪЬ',
        '  x  y ',
        'aaa bbb',
        'É Ünï',
        'Straße',
        '日本',
        'İstanbul',
        '',
    ];

    it.each(inputs)('gives the same key as the TypeScript fold for %j', async input => {
        const res = await dataSource.query('SELECT mivend_fold_key($1) AS k', [input]);
        expect(res[0].k).toBe(foldKey(input));
    });
});

describe('searchKey maintenance (real Postgres)', () => {
    it('is set by every write shape and can never stay empty for a named row', async () => {
        await rows().insert({ name: 'Щукин Ёлка' });
        expect(await keyOf('Щукин Ёлка')).toBe('wukin elka');

        await dataSource.query(`INSERT INTO lang_row (name) VALUES ('Хлеб')`);
        expect(await keyOf('Хлеб')).toBe('hleb');

        await dataSource.query(`INSERT INTO lang_row (name) SELECT name || ' 2' FROM lang_row`);
        expect(await keyOf('Хлеб 2')).toBe('hleb 2');

        await dataSource.query(`UPDATE lang_row SET name = upper(name) WHERE name = 'Хлеб'`);
        expect(await keyOf('ХЛЕБ')).toBe('hleb');

        await dataSource.query(`UPDATE lang_row SET "searchKey" = NULL`);
        const empty = await dataSource.query(
            `SELECT count(*)::int AS n FROM lang_row WHERE "searchKey" IS NULL OR "searchKey" = ''`,
        );
        expect(empty[0].n).toBe(0);
    });

    it('backfills rows that predate the trigger in bounded batches', async () => {
        await dataSource.query('ALTER TABLE lang_row DISABLE TRIGGER lang_row_search_key');
        await dataSource.query(
            `INSERT INTO lang_row (name) SELECT 'Имя ' || g FROM generate_series(1, 5) g`,
        );
        await dataSource.query('ALTER TABLE lang_row ENABLE TRIGGER lang_row_search_key');
        let batches = 0;
        for (;;) {
            const [, affected] = await dataSource.query(searchKeyBackfillBatchSql(TABLE, 2));
            if (!affected) break;
            batches += 1;
        }
        expect(batches).toBe(3);
        expect(await keyOf('Имя 4')).toBe('ima 4');
    });
});

describe('indexes and ranking on the ASCII key (real Postgres)', () => {
    // GIN serves bitmap scans only, so switching those off leaves the btree as the only way to avoid a seq scan.
    async function plan(sql: string, bitmap = true): Promise<string> {
        const runner = dataSource.createQueryRunner();
        try {
            await runner.query('SET enable_seqscan = off');
            await runner.query(`SET enable_bitmapscan = ${bitmap ? 'on' : 'off'}`);
            const res = await runner.query(`EXPLAIN ${sql}`);
            return res.map((r: Record<string, string>) => r['QUERY PLAN']).join('\n');
        } finally {
            await runner.query('RESET enable_seqscan');
            await runner.query('RESET enable_bitmapscan');
            await runner.release();
        }
    }

    it('serves a prefix from the btree and a contains from the trigram index', async () => {
        await rows().insert([{ name: 'Щукин' }, { name: 'Лещук' }, { name: 'Кот' }]);
        await dataSource.query('ANALYZE lang_row');
        expect(await plan(`SELECT 1 FROM lang_row WHERE "searchKey" LIKE 'wuk%'`, false)).toContain(
            'IDX_lang_row_searchkey_prefix',
        );
        expect(await plan(`SELECT 1 FROM lang_row WHERE "searchKey" LIKE '%uki%'`)).toContain(
            'IDX_lang_row_searchkey_trgm',
        );
    });

    it('has trigrams for a Cyrillic name even where the cluster ctype ignores Cyrillic letters', async () => {
        await rows().insert({ name: 'Щукин' });
        const res = await dataSource.query(
            `SELECT cardinality(show_trgm("searchKey")) AS n FROM lang_row`,
        );
        expect(res[0].n).toBeGreaterThan(0);
    });

    it('finds by layout, transliteration and yo, and ranks prefix before contains', async () => {
        await rows().insert(
            ['Щукин', 'Лещук', 'Скотч', 'Кот', 'Ёлка', 'Привет'].map(name => ({ name })),
        );
        expect(await names('щук')).toEqual(['Щукин', 'Лещук']);
        expect(await names('shchuk')).toEqual(['Щукин', 'Лещук']);
        expect(await names('kot')).toEqual(['Кот', 'Скотч']);
        expect(await names('ghbdtn')).toEqual(['Привет']);
        expect(await names('елка')).toEqual(['Ёлка']);
        expect(await names('ъ')).toEqual([]);
        expect(await names('100%_')).toEqual([]);
    });

    it('lists the first ten names alphabetically for an empty prefix', async () => {
        await rows().insert(
            Array.from({ length: 12 }, (_, i) => ({ name: `Имя ${String.fromCharCode(97 + i)}` })),
        );
        const first = await names('');
        expect(first).toHaveLength(10);
        expect(first).toEqual([...first].sort());
    });

    it('returns each group once, best row first, with distinct values', async () => {
        await rows().insert([
            { name: 'Опт' },
            { name: 'Опт' },
            { name: 'Розница' },
            { name: 'Розница' },
            { name: 'Розница' },
        ]);
        expect(await names('', { distinct: true })).toEqual(['Опт', 'Розница']);
        expect(await names('rozn', { distinct: true })).toEqual(['Розница']);
    });
});

describe('"Not specified" in list filters (real Postgres)', () => {
    const config: ListQueryConfig = {
        fields: {
            manager: { kind: 'string', sql: 'x."manager"', group: { sql: 'x."manager"' } },
            branch: { kind: 'id', sql: 'x."branch"' },
        },
        sortable: [],
        paramPrefix: 'f',
        defaultSql: 'x.id',
        tiebreakerSql: 'x.id',
    };

    async function pick(filter: ListFilter): Promise<string[]> {
        const qb = dataSource
            .getRepository(LangRow)
            .createQueryBuilder('x')
            .select('x.name', 'name');
        applyListFilter(config, qb, filter);
        return (await qb.orderBy('x.name').getRawMany<{ name: string }>()).map(r => r.name);
    }

    beforeEach(async () => {
        await rows().insert([
            { name: 'r1', manager: 'a', branch: 1 },
            { name: 'r2', manager: 'b', branch: 2 },
            { name: 'r3', manager: null, branch: null },
            { name: 'r4', manager: '', branch: 3 },
        ]);
    });

    it('string in with the empty member adds the unset rows to the picked ones', async () => {
        expect(await pick({ manager: { in: ['a'] } })).toEqual(['r1']);
        expect(await pick({ manager: { in: ['a', ''] } })).toEqual(['r1', 'r3', 'r4']);
        expect(await pick({ manager: { in: [''] } })).toEqual(['r3', 'r4']);
    });

    it('string notIn keeps unset rows unless the empty member drops them', async () => {
        expect(await pick({ manager: { notIn: ['a'] } })).toEqual(['r2', 'r3', 'r4']);
        expect(await pick({ manager: { notIn: ['a', ''] } })).toEqual(['r2']);
    });

    it('id kind behaves the same with a null member', async () => {
        expect(await pick({ branch: { in: [1, null] } })).toEqual(['r1', 'r3']);
        expect(await pick({ branch: { notIn: [1] } })).toEqual(['r2', 'r3', 'r4']);
        expect(await pick({ branch: { notIn: [1, null] } })).toEqual(['r2', 'r4']);
        expect(await pick({ branch: { notEq: 1 } })).toEqual(['r2', 'r3', 'r4']);
    });

    it('inGroup and notInGroup follow the group id, with the empty member for rows without a group', async () => {
        expect(await pick({ manager: { inGroup: ['a'] } })).toEqual(['r1']);
        expect(await pick({ manager: { inGroup: ['a', ''] } })).toEqual(['r1', 'r3', 'r4']);
        expect(await pick({ manager: { notInGroup: ['a'] } })).toEqual(['r2', 'r3', 'r4']);
        expect(await pick({ manager: { notInGroup: ['a', ''] } })).toEqual(['r2']);
    });
});
