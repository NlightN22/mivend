import { randomUUID } from 'crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import {
    createTestConnection,
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testRequestContext,
    testSchemaOptions,
} from 'shared';
import { ExchangeAttentionRuleRow } from '../../../entities/exchange-attention-rule.entity';
import { ExchangeAttentionRuleService } from '../../../exchange-attention-rule.service';
import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import type { UnsentOrderHealth } from '../../../unsent-order-health.service';
import { UnsentOrderHealthService } from '../../../unsent-order-health.service';

@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar', default: 'PaymentAuthorized' }) state!: string;
    @Column({ name: 'customFieldsReservationstate', type: 'varchar', nullable: true })
    reservationState!: string | null;
    @Column({ name: 'customFieldsReservationfailedat', type: 'timestamp', nullable: true })
    failedAt!: Date | null;
    @Column({ name: 'customFieldsIsexternal', type: 'boolean', default: false })
    isExternal!: boolean;
    @Column({ name: 'orderPlacedAt', type: 'timestamp', nullable: true })
    placedAt!: Date | null;
}

const { schema, extra } = testSchemaOptions('erp_unsent_order_health');
let dataSource: DataSource;
let service: UnsentOrderHealthService;
let rules: ExchangeAttentionRuleService;
// The columns are timestamps without a zone holding UTC, so the test writes UTC text, not a local-zone Date.
const ago = (minutes: number): Date =>
    new Date(new Date(Date.now() - minutes * 60_000).toISOString().replace('Z', '')) as Date;
const save = (o: Partial<TestOrder>): Promise<TestOrder> =>
    dataSource.getRepository(TestOrder).save({ placedAt: ago(1), ...o });
const read = async (): Promise<Record<string, UnsentOrderHealth>> => {
    const rows = await service.getUnsentOrders(testRequestContext);
    return Object.fromEntries(rows.map(r => [r.kind, r]));
};

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [ExchangeAttentionRuleRow, IntegrationOutboxEntry, TestOrder],
        synchronize: true,
    });
    await dataSource.initialize();
    rules = new ExchangeAttentionRuleService(createTestConnection(dataSource));
    service = new UnsentOrderHealthService(createTestConnection(dataSource), rules);
});

afterEach(async () => {
    await dataSource.getRepository(ExchangeAttentionRuleRow).clear();
    await dataSource.getRepository(IntegrationOutboxEntry).clear();
    await dataSource.query('TRUNCATE "order" RESTART IDENTITY');
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('unsent portal orders (#525)', () => {
    it('is quiet with no such orders', async () => {
        expect(await read()).toMatchObject({
            failed: { count: 0, attention: false },
            waiting: { count: 0, attention: false },
        });
    });

    it('counts a fresh failed or waiting order without raising attention', async () => {
        await save({ reservationState: 'FAILED', failedAt: ago(5) });
        await save({ reservationState: 'AWAITING_CONFIRMATION', placedAt: ago(60) });
        expect(await read()).toMatchObject({
            failed: { count: 1, stuck: 0, attention: false },
            waiting: { count: 1, stuck: 0, attention: false },
        });
    });

    it('raises attention for a failed order older than 30 minutes, separately from waiting ones', async () => {
        await save({ reservationState: 'FAILED', failedAt: ago(45) });
        await save({ reservationState: 'AWAITING_CONFIRMATION', placedAt: ago(10) });
        const rows = await read();
        expect(rows.failed).toMatchObject({ count: 1, stuck: 1, attention: true });
        expect(rows.failed.oldestAt).toBeInstanceOf(Date);
        expect(rows.waiting.attention).toBe(false);
    });

    it('follows the rule rows for the failed and the waiting limit', async () => {
        await save({ reservationState: 'FAILED', failedAt: ago(10) });
        await save({ reservationState: 'AWAITING_CONFIRMATION', placedAt: ago(100) });
        expect(await read()).toMatchObject({ failed: { stuck: 0 }, waiting: { stuck: 0 } });
        await rules.set(testRequestContext, 'unsent.failed-older-than-minutes', 5);
        await rules.set(testRequestContext, 'unsent.waiting-older-than-minutes', 60);
        expect(await read()).toMatchObject({
            failed: { stuck: 1, attention: true },
            waiting: { stuck: 1, attention: true },
        });
    });

    it('raises attention for a waiting order older than 8 hours', async () => {
        await save({ reservationState: 'AWAITING_CONFIRMATION', placedAt: ago(481) });
        expect((await read()).waiting).toMatchObject({ stuck: 1, attention: true });
    });

    it('ignores external, cancelled, cart and already sent orders', async () => {
        await save({ reservationState: 'FAILED', failedAt: ago(500), isExternal: true });
        await save({ reservationState: 'FAILED', failedAt: ago(500), state: 'Cancelled' });
        await save({ reservationState: 'FAILED', failedAt: ago(500), state: 'AddingItems' });
        const sent = await save({ reservationState: 'AWAITING_CONFIRMATION', placedAt: ago(900) });
        await dataSource.getRepository(IntegrationOutboxEntry).save({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: { orderId: String(sent.id) },
            status: 'published',
        });
        expect(await read()).toMatchObject({
            failed: { count: 0, attention: false },
            waiting: { count: 0, attention: false },
        });
    });
});
