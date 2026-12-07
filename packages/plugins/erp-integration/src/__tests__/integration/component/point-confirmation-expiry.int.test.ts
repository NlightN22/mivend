import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'crypto';
import { Column, DataSource, Entity, PrimaryGeneratedColumn } from 'typeorm';
import type { Repository } from 'typeorm';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    createTestConnection,
} from 'shared';

import type { CancelOptions } from '@mivend/plugin-reservation';

import { PointConfirmationExpiryService } from '../../../order-checks/point-confirmation-expiry.service';

// Real Postgres: waiting orders past the deadline are cancelled or flagged once; others are untouched.
@Entity('order')
class TestOrder {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) code!: string;
    @Column({ type: 'varchar', default: 'ArrangingPayment' }) state!: string;
    @Column({ name: 'orderPlacedAt', type: 'timestamp', nullable: true })
    orderPlacedAt!: Date | null;
    @Column({ name: 'customFieldsApprovalstate', type: 'varchar', nullable: true })
    approvalState!: string | null;
}

@Entity('notification')
class TestNotification {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) sourceType!: string;
    @Column({ type: 'varchar' }) sourceId!: string;
}

const { schema, extra } = testSchemaOptions('erp_point_confirmation_expiry');
let dataSource: DataSource;
let service: PointConfirmationExpiryService;
const paidOrderIds = new Set<string>();
const ctx = {} as never;

const FINDING = 'delivery.freight-point-unconfirmed';
const ordersRepo = (): Repository<TestOrder> => dataSource.getRepository(TestOrder);
const orderChecksRun = vi.fn(async (_ctx: unknown, _orderId: string, _stage: string) => ({}));
let beforeLockedCheck: ((orderId: string) => Promise<void>) | undefined;
const cancel = vi.fn(
    async (_ctx: unknown, orderId: string, _reason: string, options?: CancelOptions) => {
        await beforeLockedCheck?.(orderId);
        if (options?.stillDue) {
            const order = await dataSource
                .getRepository(TestOrder)
                .findOneByOrFail({ id: Number(orderId) });
            if (!(await options.stillDue(ctx, order as never))) return { kind: 'reserve-not-due' };
        }
        if (paidOrderIds.has(orderId)) return { kind: 'not-cancellable', reason: 'paid' };
        await dataSource.getRepository(TestOrder).update(Number(orderId), { state: 'Cancelled' });
        return { kind: 'cancelled', eventSent: false };
    },
);
const notifications = {
    send: vi.fn(async (_ctx: unknown, input: Record<string, string>) =>
        dataSource.getRepository(TestNotification).save({
            sourceType: input.sourceType,
            sourceId: input.sourceId,
        }),
    ),
};

const addFinding = (
    orderId: number,
    opts: { code?: string; stage?: string; stale?: boolean } = {},
): Promise<unknown> =>
    dataSource.query('INSERT INTO check_result VALUES ($1, $2, $3, $4, $5)', [
        'order',
        String(orderId),
        opts.code ?? FINDING,
        opts.stage ?? 'pre-send-to-erp',
        opts.stale ?? false,
    ]);

const waitingOrder = async (
    daysAgo: number,
    opts: { code?: string; stage?: string; stale?: boolean } = {},
): Promise<TestOrder> => {
    const order = await ordersRepo().save({
        code: `ORD-${randomUUID().slice(0, 6)}`,
        orderPlacedAt: new Date(Date.now() - daysAgo * 86_400_000),
    } as TestOrder);
    await addFinding(order.id, opts);
    return order;
};

const stateOf = async (id: number): Promise<string> =>
    (await dataSource.getRepository(TestOrder).findOneByOrFail({ id })).state;

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestOrder, TestNotification],
        synchronize: true,
    });
    await dataSource.initialize();
    await dataSource.query(
        'CREATE TABLE reservation ("orderId" varchar, status varchar, "expiresAt" timestamp)',
    );
    await dataSource.query(
        'CREATE TABLE reservation_term_request ("orderId" varchar, status varchar)',
    );
    await dataSource.query(
        `CREATE TABLE check_result ("subjectType" varchar, "subjectId" varchar, "checkCode" varchar,
            stage varchar, stale boolean NOT NULL DEFAULT false)`,
    );
    service = new PointConfirmationExpiryService(
        createTestConnection(dataSource),
        { create: async () => ctx } as never,
        { cancel } as never,
        notifications as never,
        { defaultReservationDays: () => 3 } as never,
        { run: orderChecksRun, recordFailure: vi.fn() } as never,
    );
});

afterEach(async () => {
    paidOrderIds.clear();
    beforeLockedCheck = undefined;
    cancel.mockClear();
    notifications.send.mockClear();
    orderChecksRun.mockReset();
    orderChecksRun.mockResolvedValue({});
    await dataSource.query(
        'TRUNCATE "order", notification, reservation, check_result RESTART IDENTITY',
    );
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

describe('point-confirmation expiry', () => {
    it('cancels a past-deadline order and leaves a within-deadline one', async () => {
        const late = await waitingOrder(4);
        const fresh = await waitingOrder(2);

        expect(await service.expireDue()).toBe(1);

        expect(await stateOf(late.id)).toBe('Cancelled');
        expect(await stateOf(fresh.id)).toBe('ArrangingPayment');
        expect(await service.expireDue()).toBe(0);
    });

    it('notifies once for an order that cannot be cancelled, across two sweeps and two at once', async () => {
        const paid = await waitingOrder(5);
        paidOrderIds.add(String(paid.id));

        await service.expireDue();
        await service.expireDue();
        await Promise.all([service.expireDue(), service.expireDue()]);

        expect(await stateOf(paid.id)).toBe('ArrangingPayment');
        expect(await dataSource.getRepository(TestNotification).count()).toBe(1);
    });

    it('leaves orders without the send-stage finding untouched', async () => {
        const otherCode = await waitingOrder(30, { code: 'delivery.freight-trading-point' });
        const otherStage = await waitingOrder(30, { stage: 'pre-reserve' });
        const cancelled = await waitingOrder(30);
        await ordersRepo().update(cancelled.id, { state: 'Cancelled' });

        expect(await service.expireDue()).toBe(0);

        expect(cancel).not.toHaveBeenCalled();
        expect(await stateOf(otherCode.id)).toBe('ArrangingPayment');
        expect(await stateOf(otherStage.id)).toBe('ArrangingPayment');
    });

    it('recomputes a stale finding first: gone when the point got confirmed, kept when it still holds', async () => {
        const confirmed = await waitingOrder(4, { stale: true });
        const waiting = await waitingOrder(4, { stale: true });
        orderChecksRun.mockImplementation(async (_c, orderId) => {
            if (orderId === String(confirmed.id)) {
                await dataSource.query('DELETE FROM check_result WHERE "subjectId" = $1', [
                    orderId,
                ]);
            } else {
                await dataSource.query(
                    'UPDATE check_result SET stale = false WHERE "subjectId" = $1',
                    [orderId],
                );
            }
            return {};
        });

        expect(await service.expireDue()).toBe(1);

        expect(await stateOf(confirmed.id)).toBe('ArrangingPayment');
        expect(await stateOf(waiting.id)).toBe('Cancelled');
        expect(orderChecksRun).toHaveBeenCalledTimes(2);
    });

    it('does not act on a stale finding that cannot be recomputed', async () => {
        const order = await waitingOrder(4, { stale: true });
        orderChecksRun.mockRejectedValue(new Error('boom'));

        expect(await service.expireDue()).toBe(0);

        expect(cancel).not.toHaveBeenCalled();
        expect(await stateOf(order.id)).toBe('ArrangingPayment');
    });

    it('leaves an approval-waiting order while its soft hold lives, then cancels it', async () => {
        const order = await waitingOrder(4);
        await dataSource
            .getRepository(TestOrder)
            .update(order.id, { approvalState: 'AWAITING_APPROVAL' });
        await dataSource.query('INSERT INTO reservation VALUES ($1, $2, $3)', [
            String(order.id),
            'soft',
            new Date(Date.now() + 3_600_000),
        ]);

        expect(await service.expireDue()).toBe(0);
        expect(cancel).not.toHaveBeenCalled();

        await dataSource.query('UPDATE reservation SET "expiresAt" = $1', [
            new Date(Date.now() - 1000),
        ]);

        expect(await service.expireDue()).toBe(1);
        expect(await stateOf(order.id)).toBe('Cancelled');
    });

    it('does not cancel when the point got confirmed between the sweep read and the cancel', async () => {
        const order = await waitingOrder(4);
        beforeLockedCheck = async () => {
            await dataSource.query('DELETE FROM check_result');
        };

        await service.expireDue();

        expect(await stateOf(order.id)).toBe('ArrangingPayment');
    });
});
