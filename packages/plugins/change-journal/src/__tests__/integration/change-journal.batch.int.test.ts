import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn, type Logger } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { JOURNAL_CHUNK_SIZE } from '../../change-journal-batch';
import { ChangeJournalSubscriber } from '../../change-journal.subscriber';
import { CHANGE_JOURNAL_DDL } from './change-journal-ddl';

@Entity('journal_bulk_probe')
class BulkProbe {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', nullable: true }) uuid!: string | null;
    @Column({ type: 'varchar' }) name!: string;
    @Column({ type: 'varchar', nullable: true }) passwordHash!: string | null;
    @Column({ type: 'jsonb', nullable: true }) payload!: object | null;
}

// Real Postgres: the entries of one operation are written together, with the same content as one at a time.
const { schema, extra } = testSchemaOptions('change_journal_batch');
let ds: DataSource;
const journalStatements: string[] = [];
const silent = (): void => undefined;
const logger: Logger = {
    logQuery: sql =>
        void (/INSERT INTO "change_journal_entry"/.test(sql) && journalStatements.push(sql)),
    logQueryError: silent,
    logQuerySlow: silent,
    logSchemaBuild: silent,
    logMigration: silent,
    log: silent,
};

const probes = (n: number): BulkProbe[] =>
    Array.from({ length: n }, (_, i) => ds.getRepository(BulkProbe).create({ name: `n${i}` }));
const count = async (): Promise<number> =>
    (await ds.query('SELECT count(*)::int AS n FROM change_journal_entry'))[0].n;
const contents = (): Promise<unknown[]> =>
    ds.query(
        `SELECT j."entityType", j.action, j."actorType", j.source, j."userId", j."entityUuid",
                j.changes - 'id' AS changes, (j."entityId" = p.id::text) AS "idMatches"
         FROM change_journal_entry j JOIN journal_bulk_probe p ON p.id::text = j."entityId" ORDER BY j.id`,
    );

beforeAll(async () => {
    await createTestSchema(schema);
    ds = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [BulkProbe],
        subscribers: [ChangeJournalSubscriber],
        synchronize: true,
        logging: ['query'],
        logger,
    });
    await ds.initialize();
    await ds.query(CHANGE_JOURNAL_DDL);
});

afterAll(async () => {
    await ds?.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await ds.query('TRUNCATE change_journal_entry, journal_bulk_probe');
    journalStatements.length = 0;
});

describe('change journal batching', () => {
    it.each([1, 2, 50, JOURNAL_CHUNK_SIZE, 2 * JOURNAL_CHUNK_SIZE + 1])(
        'writes %i saved rows with one statement per chunk',
        async n => {
            await ds.getRepository(BulkProbe).save(probes(n));
            expect(journalStatements).toHaveLength(Math.ceil(n / JOURNAL_CHUNK_SIZE));
            expect(await count()).toBe(n);
        },
    );

    it('batches updates, removes and a multi-row insert without a save', async () => {
        const repo = ds.getRepository(BulkProbe);
        await repo.insert(probes(20));
        const rows = await repo.find();
        rows.forEach(r => (r.name = `${r.name}!`));
        await repo.save(rows);
        await repo.remove(rows);
        expect(journalStatements).toHaveLength(3);
        expect(await count()).toBe(60);
    });

    it('writes the same entries together as one at a time', async () => {
        const values = [
            { uuid: '00000000-0000-4000-8000-000000000001', name: 'quote " \\ {a,b} NULL' },
            { name: 'secret', passwordHash: 'hash-one', payload: { token: 't', list: [1, 'x'] } },
            { name: '', payload: null },
        ];
        const repo = ds.getRepository(BulkProbe);
        for (const value of values) await repo.save(repo.create(value));
        const single = await contents();
        await ds.query('TRUNCATE change_journal_entry, journal_bulk_probe');
        await repo.save(values.map(value => repo.create(value)));
        expect(await contents()).toEqual(single);
        expect(JSON.stringify(single)).not.toMatch(/hash-one/);
    });

    it('keeps entries readable inside the transaction and drops them with a raw savepoint', async () => {
        await ds.transaction(async em => {
            await em.query('SAVEPOINT step');
            await em.save(probes(3));
            expect(await em.query('SELECT count(*)::int AS n FROM change_journal_entry')).toEqual([
                { n: 3 },
            ]);
            await em.query('ROLLBACK TO SAVEPOINT step');
            await em.save(probes(2));
        });
        expect(await count()).toBe(2);
    });

    it('rolls back the whole save when the batched journal write fails', async () => {
        await ds.query('ALTER TABLE change_journal_entry RENAME TO change_journal_entry_off');
        try {
            await expect(ds.getRepository(BulkProbe).save(probes(5))).rejects.toThrow();
            expect(await ds.getRepository(BulkProbe).count()).toBe(0);
        } finally {
            await ds.query('ALTER TABLE change_journal_entry_off RENAME TO change_journal_entry');
        }
    });

    it('keeps the entries of concurrent transactions apart', async () => {
        const results = await Promise.allSettled([
            ds.transaction(em => em.save(probes(30))),
            ds.transaction(async em => {
                await em.save(probes(40));
                throw new Error('abort');
            }),
        ]);
        expect(results.map(r => r.status)).toEqual(['fulfilled', 'rejected']);
        expect(await count()).toBe(30);
    });
});
