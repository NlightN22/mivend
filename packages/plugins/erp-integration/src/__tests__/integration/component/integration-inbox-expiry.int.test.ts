import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxExpiryState } from '../../../entities/inbox-expiry-state.entity';
import { DataSource } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';

import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import { IntegrationInboxService } from '../../../integration-inbox.service';
import { drainExpiry } from './expiry-drain';
import { makeInboxProcessor } from './inbox-processor-helpers';
import { IntegrationInboxExpiryService } from '../../../integration-inbox-expiry.service';
import { INBOX_EXPIRY_PASS_INTERVAL_MS, INBOX_EXPIRY_SLICE_SIZE } from '../../../types';
import { testRequestContextService } from '../../test-request-context-service';

// Real Postgres: the id-ordered slice, the advisory try-lock and the statement timeout exist only at the DB level.
let dataSource: DataSource;
let expiry: IntegrationInboxExpiryService;

const { schema, extra } = testSchemaOptions('erp_integration_inbox_expiry');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [InboxExpiryState, IntegrationInboxEvent],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        `CREATE TABLE "order" (id serial PRIMARY KEY, "customFieldsErporderid" varchar,
            "customFieldsErpchangedversion" varchar, "customFieldsErpstateversion" varchar)`,
    );
});

beforeEach(() => {
    expiry = new IntegrationInboxExpiryService(
        createTestConnection(dataSource),
        testRequestContextService,
    );
});

afterEach(async () => {
    await dataSource.getRepository(IntegrationInboxEvent).clear();
    await dataSource.query(`TRUNCATE "order", integration_inbox_expiry_state`);
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function insert(
    eventId: string,
    status: string,
    payload: string,
    ageDays: number,
    entityId = 'e1',
    version = '1',
    stream = 'stock',
): Promise<void> {
    await dataSource.query(
        `INSERT INTO integration_inbox_event (stream, entity_id, version, source_event_id, payload, status, created_at)
         VALUES ($7, $1, $2, $3, $4::jsonb, $5, now() - make_interval(days => $6::int))`,
        [entityId, version, eventId, payload, status, ageDays, stream],
    );
}

const drain = (): Promise<number> => drainExpiry(expiry);

async function remaining(): Promise<string[]> {
    const rows: Array<{ source_event_id: string }> = await dataSource.query(
        'SELECT source_event_id FROM integration_inbox_event ORDER BY id',
    );
    return rows.map(r => r.source_event_id);
}

describe('IntegrationInboxExpiryService (integration, real Postgres)', () => {
    it('deletes only old tombstoned processed rows and keeps the newest row, recent tombstones and other statuses', async () => {
        await insert('old-tomb', 'processed', '{}', 30);
        await insert('old-newest', 'processed', '{"real":1}', 30, 'e1', '2');
        await insert('old-failed', 'failed', '{}', 30);
        await insert('old-pending', 'pending', '{}', 30);
        await insert('recent-tomb', 'processed', '{}', 1);

        expect(await drain()).toBe(1);

        expect(await remaining()).toEqual([
            'old-newest',
            'old-failed',
            'old-pending',
            'recent-tomb',
        ]);
    });

    it('drops the newest tombstoned row of a version-guarded stream past the floor window, not inside it', async () => {
        await insert(
            'sale-old',
            'processed',
            '{}',
            40,
            'd1',
            '2026-01-01',
            'goods-and-services-sale',
        );
        await insert(
            'sale-in-window',
            'processed',
            '{}',
            10,
            'd2',
            '2026-01-01',
            'goods-and-services-sale',
        );
        await insert('stock-old', 'processed', '{}', 40, 's1', '2026-01-01', 'stock');

        await drain();

        expect(await remaining()).toEqual(['sale-in-window', 'stock-old']);
    });

    describe('order streams hand their floor version to the order before the row goes (#414)', () => {
        const stored = async (): Promise<Array<Record<string, string | null>>> =>
            dataSource.query(
                `SELECT "customFieldsErpchangedversion" AS changed, "customFieldsErpstateversion" AS state
                   FROM "order" ORDER BY id`,
            );

        it('stamps the version, then deletes the floor rows past the window', async () => {
            await dataSource.query(`INSERT INTO "order" ("customFieldsErporderid") VALUES ('o1')`);
            await insert(
                'chg',
                'processed',
                '{}',
                40,
                'o1',
                '2026-10-01T10:00:00Z',
                'order-changed',
            );
            await insert('st', 'processed', '{}', 40, 'o1', '2026-10-02T10:00:00Z', 'order-state');

            await drain();

            expect(await remaining()).toEqual([]);
            expect(await stored()).toEqual([
                { changed: '2026-10-01T10:00:00Z', state: '2026-10-02T10:00:00Z' },
            ]);
        });

        it('never lowers a version the order already holds', async () => {
            await dataSource.query(
                `INSERT INTO "order" ("customFieldsErporderid", "customFieldsErpchangedversion")
                 VALUES ('o1', '2026-11-20T10:00:00Z')`,
            );
            await insert(
                'chg',
                'processed',
                '{}',
                40,
                'o1',
                '2026-10-01T10:00:00Z',
                'order-changed',
            );

            await drain();

            expect(await remaining()).toEqual([]);
            expect((await stored())[0].changed).toBe('2026-11-20T10:00:00Z');
        });

        it('keeps the floor row and the order untouched inside the window', async () => {
            await dataSource.query(`INSERT INTO "order" ("customFieldsErporderid") VALUES ('o1')`);
            await insert(
                'chg',
                'processed',
                '{}',
                10,
                'o1',
                '2026-10-01T10:00:00Z',
                'order-changed',
            );

            await drain();

            expect(await remaining()).toEqual(['chg']);
            expect(await stored()).toEqual([{ changed: null, state: null }]);
        });
    });

    it('keeps an old tombstone whose entity has no full-payload processed row', async () => {
        await insert('orphan-tomb', 'processed', '{}', 30, 'e-orphan');
        await insert('pending-only', 'pending', '{"real":1}', 30, 'e-orphan', '2');

        expect(await drain()).toBe(0);

        expect(await remaining()).toEqual(['orphan-tomb', 'pending-only']);
    });

    it('runs a full pass at most once per interval', async () => {
        await drain();
        await insert('old-tomb', 'processed', '{}', 30);
        await insert('old-newest', 'processed', '{"real":1}', 30, 'e1', '2');

        expect(await expiry.deleteExpiredTombstones(30_000)).toEqual({
            deleted: 0,
            finished: true,
            outcome: 'skipped',
            notDue: true,
        });
    });

    it('settles a redelivery of a deleted event as superseded without calling the handler', async () => {
        await insert('evt-old', 'processed', '{}', 30, 'e1', '2');
        await insert('evt-new', 'processed', '{"real":1}', 30, 'e1', '5');
        expect(await drain()).toBe(1);
        const connection = createTestConnection(dataSource);
        const inbox = new IntegrationInboxService(connection);
        await inbox.enqueue(testRequestContext, {
            stream: 'stock',
            entityId: 'e1',
            version: '2',
            sourceEventId: 'evt-old',
            payload: { stale: true },
        });
        const apply = vi.fn();

        const { processed } = await makeInboxProcessor(
            dataSource,
            inbox,
            apply,
        ).processPendingBatch();

        expect(processed).toBe(1);
        expect(apply).not.toHaveBeenCalled();
        const [row]: Array<{ outcome: string }> = await dataSource.query(
            `SELECT outcome FROM integration_inbox_event WHERE source_event_id = 'evt-old'`,
        );
        expect(row.outcome).toBe('superseded');
    });

    it('drains a backlog larger than one slice over several bounded ticks and is a no-op afterwards', async () => {
        const total = INBOX_EXPIRY_SLICE_SIZE + 700;
        await dataSource.query(
            `INSERT INTO integration_inbox_event (stream, entity_id, version, source_event_id, payload, status, created_at)
             SELECT 'stock', 'e1', g::text, 'evt-' || g, '{}'::jsonb, 'processed', now() - interval '30 days'
               FROM generate_series(1, $1) g`,
            [total],
        );
        await insert('keep', 'processed', '{"real":1}', 30, 'e1', '999999');

        const first = await expiry.deleteExpiredTombstones(30_000);
        expect(first.finished).toBe(false);
        expect(first.deleted).toBe(INBOX_EXPIRY_SLICE_SIZE);

        expect(first.deleted + (await drain())).toBe(total);
        expect(await remaining()).toEqual(['keep']);
        expect(await drain()).toBe(0);
    });

    it('skips while another sweep holds the lock and leaves rows untouched', async () => {
        await insert('old-tomb', 'processed', '{}', 30);
        const holder = dataSource.createQueryRunner();
        await holder.startTransaction();
        await holder.query(`select pg_advisory_xact_lock(hashtextextended('inbox-expiry', 0))`);
        try {
            expect(await expiry.deleteExpiredTombstones(30_000)).toEqual({
                deleted: 0,
                finished: true,
                outcome: 'skipped',
            });
        } finally {
            await holder.rollbackTransaction();
            await holder.release();
        }
        expect(await remaining()).toEqual(['old-tomb']);
    });

    it('treats a statement timeout as a skipped tick and recovers afterwards', async () => {
        await insert('old-tomb', 'processed', '{}', 30);
        await insert('old-newest', 'processed', '{"real":1}', 30, 'e1', '2');
        const blocker = dataSource.createQueryRunner();
        await blocker.startTransaction();
        await blocker.query('LOCK TABLE integration_inbox_event IN ACCESS EXCLUSIVE MODE');
        try {
            expect(await expiry.deleteExpiredTombstones(200)).toEqual({
                deleted: 0,
                finished: true,
                outcome: 'timeout',
            });
        } finally {
            await blocker.rollbackTransaction();
            await blocker.release();
        }
        expect(await drain()).toBe(1);
    });

    it('keeps the position of the pass in the database for the next process', async () => {
        await insert('old', 'processed', '{}', 40);
        await insert('new', 'processed', '{}', 40, 'e1', '2');
        await dataSource.query(
            `INSERT INTO integration_inbox_expiry_state (name, cursor)
             VALUES ('tombstones', (SELECT max(id) FROM integration_inbox_event))`,
        );
        const restarted = new IntegrationInboxExpiryService(
            createTestConnection(dataSource),
            testRequestContextService,
        );
        // Everything lies behind the stored cursor: the pass ends there and the next one is scheduled.
        expect((await restarted.deleteExpiredTombstones(5000)).deleted).toBe(0);
        expect((await expiry.deleteExpiredTombstones(5000)).outcome).toBe('skipped');
        await dataSource.query(`UPDATE integration_inbox_expiry_state SET "nextPassAt" = now()`);
        expect((await expiry.deleteExpiredTombstones(5000)).deleted).toBe(1);
    });

    it('waits a day after a finished pass before reading the whole table again', async () => {
        await insert('old', 'processed', '{}', 40);
        await expiry.deleteExpiredTombstones(5000);
        const [row] = await dataSource.query(
            `SELECT extract(epoch from ("nextPassAt" - now())) * 1000 AS wait_ms FROM integration_inbox_expiry_state`,
        );
        expect(INBOX_EXPIRY_PASS_INTERVAL_MS).toBe(24 * 60 * 60_000);
        expect(Number(row.wait_ms)).toBeGreaterThan(INBOX_EXPIRY_PASS_INTERVAL_MS - 60_000);
        expect(Number(row.wait_ms)).toBeLessThanOrEqual(INBOX_EXPIRY_PASS_INTERVAL_MS);
    });
});
