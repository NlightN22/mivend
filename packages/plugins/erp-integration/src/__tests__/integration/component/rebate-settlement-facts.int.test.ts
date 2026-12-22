import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DataSource } from 'typeorm';
import type { KafkaMessage } from 'kafkajs';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';
import { RebateTransferStatusService } from '@mivend/plugin-rebate';

import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import { RebateSettlementHandler } from '../../../handlers/rebate-settlement.handler';
import { IntegrationInboxService } from '../../../integration-inbox.service';
import { storeClassified } from '../../../kafka-consumer-store';
import { classifyRebateSettlementMessage } from '../../../rebate-settlement-message';
import { makeInboxProcessor } from './inbox-processor-helpers';

// Real Postgres, real inbox, handler and status service; only the broker is absent (messages are built here).
const { schema, extra } = testSchemaOptions('erp_rebate_facts');
const UUID = '55555555-5555-4555-8555-555555555555';
const UNKNOWN = '77777777-7777-4777-8777-777777777777';

let db: DataSource;
let inbox: IntegrationInboxService;
let offset = 0;

const fact = (type: string, eventId: string, extra: object = {}, uuid = UUID): object => ({
    type,
    eventId,
    settlementUuid: uuid,
    version: 1,
    occurredAt: '2026-12-14T10:00:00Z',
    ...extra,
});

async function deliver(body: unknown): Promise<void> {
    const message = {
        key: Buffer.from(UUID),
        value: Buffer.concat([Buffer.from([0, 0, 0, 0, 1]), Buffer.from(JSON.stringify(body))]),
        offset: String(offset++),
        timestamp: '0',
        attributes: 0,
        headers: {},
    } as KafkaMessage;
    const classified = classifyRebateSettlementMessage(message, 0);
    if (classified.kind === 'skipped') return;
    await storeClassified(
        inbox,
        testRequestContext,
        classified,
        'rebate-settlement',
        message.offset,
    );
}

async function process(): Promise<void> {
    const handler = new RebateSettlementHandler(
        new RebateTransferStatusService(createTestConnection(db)),
    );
    const apply = vi.fn((ctx, id, payload) => handler.apply(ctx, id, payload));
    await makeInboxProcessor(db, inbox, apply).processPendingBatch(['rebate-settlement']);
}

const settlement = async (): Promise<{ status: string; erpId: string | null }> =>
    (
        await db.query(
            `SELECT "erpTransferStatus" AS status, "erpId" FROM rebate_settlement WHERE uuid = $1`,
            [UUID],
        )
    )[0];

beforeAll(async () => {
    await createTestSchema(schema);
    db = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [IntegrationInboxEvent],
        synchronize: true,
    });
    await db.initialize();
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, "baseFigure" jsonb,  assortment jsonb,id serial primary key, uuid uuid, "erpTransferStatus" varchar default 'not_sent',
        "erpId" varchar, "erpTransferNote" varchar, "updatedAt" timestamp default now())`);
    await db.query(`CREATE TABLE rebate_settlement_part (id serial primary key, uuid uuid, "settlementUuid" uuid, "organizationId" varchar, number varchar,
        amount bigint, "erpTransferStatus" varchar default 'not_sent', "erpId" varchar, "erpTransferNote" varchar, "updatedAt" timestamp default now())`);
    inbox = new IntegrationInboxService(createTestConnection(db));
});

afterEach(async () => {
    await db.getRepository(IntegrationInboxEvent).clear();
    await db.query(`TRUNCATE rebate_settlement_part, rebate_settlement RESTART IDENTITY`);
});

afterAll(async () => {
    await db?.destroy();
    await dropTestSchema(schema);
});

describe('rebate settlement facts through the inbox', () => {
    const seed = (): Promise<unknown> =>
        db.query(`INSERT INTO rebate_settlement (uuid) VALUES ($1)`, [UUID]);

    it('a redelivered fact leaves one inbox row and one effect', async () => {
        await seed();
        const posted = fact('posted', 'e-1', { erpDocumentId: 'doc-1', erpDocumentNumber: 'N-7' });
        await deliver(posted);
        await deliver(posted);
        await process();
        expect(await db.getRepository(IntegrationInboxEvent).count()).toBe(1);
        expect(await settlement()).toEqual({ status: 'posted', erpId: 'doc-1' });
    });

    it('an older fact arriving after a newer one does not move the status back', async () => {
        await seed();
        await deliver(fact('posted', 'e-1', { erpDocumentId: 'doc-1', erpDocumentNumber: 'N-7' }));
        await process();
        await deliver(fact('accepted', 'e-2'));
        await deliver(fact('rejected', 'e-3', { reason: 'stale' }));
        await process();
        expect(await settlement()).toEqual({ status: 'posted', erpId: 'doc-1' });
        const rows = await db.getRepository(IntegrationInboxEvent).find();
        expect(rows.every(row => row.status === 'processed')).toBe(true);
    });

    it('an unknown settlement is a processed noop that touches nothing', async () => {
        await seed();
        await deliver(fact('accepted', 'e-1', {}, UNKNOWN));
        await process();
        const [row] = await db.getRepository(IntegrationInboxEvent).find();
        expect(row).toMatchObject({ status: 'processed', outcome: 'noop' });
        expect((await settlement()).status).toBe('not_sent');
    });

    it('a malformed message is dead-lettered and never processed', async () => {
        await seed();
        await deliver({ type: 'posted', eventId: 'e-1', settlementUuid: UUID, version: 1 });
        await process();
        const [row] = await db.getRepository(IntegrationInboxEvent).find();
        expect(row.status).not.toBe('processed');
        expect((await settlement()).status).toBe('not_sent');
    });
});
