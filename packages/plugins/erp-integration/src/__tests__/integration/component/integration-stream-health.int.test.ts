import type { TransactionalConnection } from '@vendure/core';
import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    createTestConnection,
    testRequestContext,
} from 'shared';

import { OrderStatusReference, seedTestOrderStatuses } from '@mivend/plugin-erp-order';
import { ExchangeAttentionRuleRow } from '../../../entities/exchange-attention-rule.entity';
import { ExchangeAttentionRuleService } from '../../../exchange-attention-rule.service';
import { IntegrationInboxEvent } from '../../../entities/integration-inbox-event.entity';
import type { KafkaConsumerLagEntry } from '../../../entities/kafka-consumer-lag.entity';
import { IntegrationInboxHealthService } from '../../../integration-inbox-health.service';
import { IntegrationInboxService } from '../../../integration-inbox.service';
import { VariantUnitHealthService } from '../../../variant-unit-health.service';
import { OrderCheckHealthService } from '../../../order-checks/order-check-health.service';
import { RejectedOrderHealthService } from '../../../rejected-order-health.service';
import { UnsentOrderHealthService } from '../../../unsent-order-health.service';
import type { OutboxHealthByEventType } from '../../../outbox-health';
import { IntegrationOutboxHealthService } from '../../../integration-outbox-health.service';
import { HELD_SKIP_REASON } from '../../../order-checks/order-send-hold.service';
import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import type { ContractVersionClient } from '../../../contract-version.client';
import { IntegrationStreamHealthResolver } from '../../../integration-stream-health.resolver';
import { ALL_INBOUND_STREAMS } from '../../../types';
import type { ErpIntegrationPluginOptions } from '../../../types';

@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'ArrangingPayment' }) state!: string;
    @Column({ name: 'customFieldsErpstatus', type: 'varchar', nullable: true })
    erpStatus!: string | null;
}

let dataSource: DataSource;
let inbox: IntegrationInboxService;
let resolver: IntegrationStreamHealthResolver;
let rules: ExchangeAttentionRuleService;
let lagRows: KafkaConsumerLagEntry[] = [];

const { schema, extra } = testSchemaOptions('erp_integration_stream_health');

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [
            ExchangeAttentionRuleRow,
            IntegrationInboxEvent,
            IntegrationOutboxEntry,
            OrderStatusReference,
            TestOrder,
        ],
        synchronize: true,
    });
    await dataSource.initialize();
    await seedTestOrderStatuses((sql, params) => dataSource.query(sql, params));
    inbox = new IntegrationInboxService(createTestConnection(dataSource));
    const topics = Object.fromEntries(ALL_INBOUND_STREAMS.map(s => [s, `topic-${s}`]));
    rules = new ExchangeAttentionRuleService(createTestConnection(dataSource));
    resolver = new IntegrationStreamHealthResolver(
        { kafkaConsumer: { topics } } as unknown as ErpIntegrationPluginOptions,
        {
            getRepository: () => ({ find: async () => lagRows }),
        } as unknown as TransactionalConnection,
        new IntegrationInboxHealthService(createTestConnection(dataSource)),
        new IntegrationOutboxHealthService(createTestConnection(dataSource), rules),
        { getLatestVersion: async () => '99.0.0' } as unknown as ContractVersionClient,
        new VariantUnitHealthService(createTestConnection(dataSource)),
        new RejectedOrderHealthService(createTestConnection(dataSource)),
        new OrderCheckHealthService(createTestConnection(dataSource)),
        new UnsentOrderHealthService(createTestConnection(dataSource), rules),
        rules,
    );
});

afterEach(async () => {
    await dataSource.getRepository(IntegrationInboxEvent).clear();
    lagRows = [];
    await dataSource.getRepository(IntegrationOutboxEntry).clear();
    await dataSource.getRepository(ExchangeAttentionRuleRow).clear();
    await dataSource.query('TRUNCATE "order" RESTART IDENTITY');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('integrationStreamHealth', () => {
    it('returns every consumed stream with zero backlog', async () => {
        const { streams } = await resolver.integrationStreamHealth(testRequestContext);
        const byStream = Object.fromEntries(streams.map(s => [s.stream, s]));

        expect(byStream.bank).toMatchObject({ pending: 0, failed: 0, lag: null, drift: null });
        expect(byStream['order-change-result']).toMatchObject({ consumed: true, drift: null });
        expect(streams.filter(s => s.drift !== null)).toEqual([]);
    });

    it('merges seeded inbox rows and lag rows into the stream row', async () => {
        await inbox.enqueue(testRequestContext, {
            stream: 'bank',
            entityId: 'b-1',
            version: '1',
            sourceEventId: 'evt-health-1',
            payload: {},
        });
        lagRows = [
            {
                topic: 'topic-bank',
                stream: 'bank',
                partition: 0,
                committedOffset: '5',
                endOffset: '9',
                lag: '4',
                polledAt: new Date(),
            } as KafkaConsumerLagEntry,
        ];

        const { streams } = await resolver.integrationStreamHealth(testRequestContext);
        const bank = streams.find(s => s.stream === 'bank')!;

        expect(bank.pending).toBe(1);
        expect(bank.oldestPendingAt).toBeInstanceOf(Date);
        expect(bank.lag).toMatchObject({ topic: 'topic-bank', totalLag: '4' });
    });

    it('counts a handler no-op of the last 24 h on the stream row, with its reason', async () => {
        const row = await inbox.enqueue(testRequestContext, {
            stream: 'bank',
            entityId: 'b-noop',
            version: '1',
            sourceEventId: 'evt-noop',
            payload: {},
        });
        await inbox.markProcessedUnclaimed(
            testRequestContext,
            row.id,
            'noop',
            'bank b-noop: missing name/bik, skipping',
        );

        const { streams } = await resolver.integrationStreamHealth(testRequestContext);

        expect(streams.find(st => st.stream === 'bank')).toMatchObject({
            noop24h: 1,
            lastNoopReason: 'bank b-noop: missing name/bik, skipping',
            pending: 0,
        });
    });

    it('flags inbox rows for a stream unknown to contract and config', async () => {
        await dataSource.query(
            `INSERT INTO integration_inbox_event (stream, entity_id, version, source_event_id, payload, status)
             VALUES ('ghost-stream', 'g-1', '1', 'evt-ghost', '{}', 'pending')`,
        );

        const { streams } = await resolver.integrationStreamHealth(testRequestContext);

        expect(streams.find(s => s.stream === 'ghost-stream')).toMatchObject({
            drift: 'UNKNOWN_STREAM',
            pending: 1,
        });
    });

    it('reports contract version drift against the latest published version', async () => {
        const { versionDrift } = await resolver.integrationStreamHealth(testRequestContext);
        expect(versionDrift).toMatchObject({ latest: '99.0.0', status: 'BEHIND' });
    });
});

describe('integrationOutboxHealth', () => {
    it('groups outbox rows per event type with pending, failed, oldest pending and last error', async () => {
        const repo = dataSource.getRepository(IntegrationOutboxEntry);
        await repo.save([
            { eventId: randomUUID(), eventType: 'order.confirmed', payload: {}, status: 'pending' },
            {
                eventId: randomUUID(),
                eventType: 'order.confirmed',
                payload: {},
                status: 'failed',
                retryCount: 5,
                lastError: 'broker down',
                lastErrorAt: new Date(),
            },
            {
                eventId: randomUUID(),
                eventType: 'order.cancelled',
                payload: {},
                status: 'published',
                publishedAt: new Date(),
            },
        ]);

        const rows = await resolver.integrationOutboxHealth(testRequestContext);
        const byType = Object.fromEntries(rows.map(r => [r.eventType, r]));

        expect(byType['order.confirmed']).toMatchObject({
            pending: 1,
            failed: 1,
            lastError: 'broker down',
        });
        expect(byType['order.confirmed'].oldestPendingAt).toBeInstanceOf(Date);
        expect(byType['order.cancelled']).toMatchObject({ pending: 0, failed: 0, lastError: null });
    });

    it('lists every registered outbound type with zeros for an empty outbox', async () => {
        const rows = await resolver.integrationOutboxHealth(testRequestContext);

        expect(rows.map(row => row.eventType).sort()).toEqual([
            'contract.changed',
            'counterparty.changed',
            'order.cancel-requested',
            'order.confirmed',
            'rebate-settlement.ready',
            'trading-point.changed',
        ]);
        for (const row of rows) {
            expect(row).toMatchObject({ pending: 0, failed: 0, skipped: 0 });
        }
    });

    describe('attention flag (#525)', () => {
        const saveRow = (o: Record<string, unknown>): Promise<IntegrationOutboxEntry> =>
            dataSource.getRepository(IntegrationOutboxEntry).save({
                eventId: randomUUID(),
                eventType: 'order.confirmed',
                payload: { orderId: 'o-1' },
                ...o,
            });
        const confirmed = async (): Promise<OutboxHealthByEventType> =>
            (await resolver.integrationOutboxHealth(testRequestContext)).find(
                r => r.eventType === 'order.confirmed',
            )!;
        const ago = (minutes: number): Date => new Date(Date.now() - minutes * 60_000);

        it('is off for a fresh pending row with few retries and for held or skipped rows', async () => {
            await saveRow({ status: 'pending', retryCount: 5 });
            await saveRow({ status: 'skipped', lastError: 'x', createdAt: ago(600) });
            expect(await confirmed()).toMatchObject({
                stuck: 0,
                attention: false,
                maxRetryCount: 5,
            });
        });

        it('lights up for a pending row older than 30 minutes', async () => {
            await saveRow({ status: 'pending', createdAt: ago(31) });
            expect(await confirmed()).toMatchObject({ stuck: 1, attention: true });
        });

        it('lights up for a pending row retried more than 5 times and reports the retry count and next retry', async () => {
            const next = new Date(Date.now() + 600_000);
            await saveRow({
                status: 'pending',
                retryCount: 14,
                nextRetryAt: next,
                lastError: 'Schema Registry rejected registration: 409',
                lastErrorAt: new Date(),
            });
            const row = await confirmed();
            expect(row).toMatchObject({ stuck: 1, attention: true, maxRetryCount: 14 });
            expect(row.nextRetryAt?.getTime()).toBe(next.getTime());
        });

        it('follows the rule rows: a changed threshold moves the flag with no code change', async () => {
            await saveRow({ status: 'pending', createdAt: ago(10), retryCount: 3 });
            expect(await confirmed()).toMatchObject({ stuck: 0, attention: false });
            await rules.set(testRequestContext, 'outbox.pending-older-than-minutes', 5);
            expect(await confirmed()).toMatchObject({ stuck: 1, attention: true });
            await rules.set(testRequestContext, 'outbox.pending-older-than-minutes', 60);
            await rules.set(testRequestContext, 'outbox.retries-above', 2);
            expect(await confirmed()).toMatchObject({ stuck: 1, attention: true });
        });

        it('lights up for a failed row and drops back once the row is published', async () => {
            const failed = await saveRow({ status: 'failed', retryCount: 3 });
            expect((await confirmed()).attention).toBe(true);
            await dataSource
                .getRepository(IntegrationOutboxEntry)
                .update({ id: failed.id }, { status: 'published', publishedAt: new Date() });
            expect(await confirmed()).toMatchObject({ stuck: 0, attention: false });
        });
    });

    it('counts skipped rows separately and reports the last skip reason, not as a publish error', async () => {
        await dataSource.getRepository(IntegrationOutboxEntry).save({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: { orderId: 'o-1' },
            status: 'skipped',
            lastError: 'line 1 has no organizationId',
            lastErrorAt: new Date(),
        });

        const row = (await resolver.integrationOutboxHealth(testRequestContext)).find(
            r => r.eventType === 'order.confirmed',
        )!;

        expect(row).toMatchObject({
            skipped: 1,
            held: 0,
            pending: 0,
            lastSkipReason: 'line 1 has no organizationId',
            lastError: null,
        });
    });

    it('does not count a skipped confirmed row of a cancelled order', async () => {
        const orders = dataSource.getRepository(TestOrder);
        const cancelled = await orders.save({ state: 'Cancelled' });
        const waiting = await orders.save({});
        for (const order of [cancelled, waiting]) {
            await dataSource.getRepository(IntegrationOutboxEntry).save({
                eventId: randomUUID(),
                eventType: 'order.confirmed',
                payload: { orderId: String(order.id) },
                status: 'skipped',
                lastError: 'courier delivery without a trading point',
                lastErrorAt: new Date(),
            });
        }

        const row = (await resolver.integrationOutboxHealth(testRequestContext)).find(
            r => r.eventType === 'order.confirmed',
        )!;

        expect(row.skipped).toBe(1);
    });

    it('counts a send held by policy as held, not as skipped', async () => {
        await dataSource.getRepository(IntegrationOutboxEntry).save({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: { orderId: 'o-2' },
            status: 'skipped',
            lastError: HELD_SKIP_REASON,
            lastErrorAt: new Date(),
        });

        const row = (await resolver.integrationOutboxHealth(testRequestContext)).find(
            r => r.eventType === 'order.confirmed',
        )!;

        expect(row).toMatchObject({ skipped: 0, held: 1, lastSkipReason: null, lastError: null });
    });

    it('keeps the last skip reason of a real skip when a held row is newer', async () => {
        const repo = dataSource.getRepository(IntegrationOutboxEntry);
        await repo.save({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: { orderId: 'o-3' },
            status: 'skipped',
            lastError: 'line 1 has no organizationId',
            lastErrorAt: new Date(Date.now() - 60_000),
        });
        await repo.save({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: { orderId: 'o-4' },
            status: 'skipped',
            lastError: HELD_SKIP_REASON,
            lastErrorAt: new Date(),
        });

        const row = (await resolver.integrationOutboxHealth(testRequestContext)).find(
            r => r.eventType === 'order.confirmed',
        )!;

        expect(row).toMatchObject({
            skipped: 1,
            held: 1,
            lastSkipReason: 'line 1 has no organizationId',
        });
    });
});

describe('variantUnitHealth', () => {
    beforeAll(async () => {
        await dataSource.query(`CREATE TABLE IF NOT EXISTS product_variant (
            id serial PRIMARY KEY, "deletedAt" timestamp, "customFieldsDefaultsalesunitid" varchar)`);
        await dataSource.query(
            `CREATE TABLE IF NOT EXISTS unit_record (id serial PRIMARY KEY, "entityId" varchar)`,
        );
    });

    afterEach(async () => {
        await dataSource.query('TRUNCATE product_variant, unit_record');
    });

    it('counts variants naming a unit and those whose unit has not arrived; ignores deleted and unit-less variants', async () => {
        await dataSource.query(`INSERT INTO unit_record ("entityId") VALUES ('u-known')`);
        await dataSource.query(`INSERT INTO product_variant ("customFieldsDefaultsalesunitid", "deletedAt") VALUES
            ('u-known', NULL), ('u-missing', NULL), ('u-missing', NULL), (NULL, NULL), ('u-missing', now())`);

        expect(await resolver.variantUnitHealth(testRequestContext)).toEqual({
            total: 3,
            unitMissing: 2,
        });
    });

    it('is zero/zero when no variant names a unit', async () => {
        expect(await resolver.variantUnitHealth(testRequestContext)).toEqual({
            total: 0,
            unitMissing: 0,
        });
    });
});

describe('rejectedOrderCount', () => {
    beforeAll(async () => {
        await dataSource.query(`CREATE TABLE IF NOT EXISTS "order" (
            id serial PRIMARY KEY, "customFieldsErpstatus" varchar)`);
    });

    afterEach(async () => {
        await dataSource.query('TRUNCATE "order"');
    });

    it('counts only orders currently rejected by the ERP', async () => {
        await dataSource.query(`INSERT INTO "order" ("customFieldsErpstatus") VALUES
            ('REJECTED'), ('REJECTED'), ('SENT_TO_ERP'), (NULL)`);

        expect(await resolver.rejectedOrderCount(testRequestContext)).toBe(2);
    });

    it('is zero when no order is rejected', async () => {
        expect(await resolver.rejectedOrderCount(testRequestContext)).toBe(0);
    });
});
