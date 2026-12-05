import { OrderStatusReference, seedTestOrderStatuses } from '@mivend/plugin-erp-order';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Column, DataSource, Entity, EntityManager, Index, PrimaryGeneratedColumn } from 'typeorm';
import { Order } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    createTestSchema,
    withOrderCancelLocks,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
} from 'shared';

import { Reservation } from '../../../entities/reservation.entity';
import { RejectedOrderReleaseService } from '../../../rejected-order-release.service';
import { ReservationExpiryService } from '../../../reservation-expiry.service';
import { ReservationSettings } from '../../../reservation-settings';

// Service takes a raw DataSource and real Vendure entity classes; Order is too heavy to
// isolate standalone, so the fake sits at the DataSource/EntityManager boundary, not the service.

// Embedded type (flattened columns), not jsonb — mirrors Vendure's own CustomOrderFields
// storage, needed for the REJECTED-deadline query's `where: { customFields: { ... } }` below.
class TestOrderCustomFields {
    @Column({ type: 'varchar', nullable: true }) reservationState!: string | null;
    @Column({ type: 'varchar', nullable: true }) erpStatus!: string | null;
    @Column({ type: 'timestamp', nullable: true }) erpStatusAt!: Date | null;
}

@Entity('reservation_test_order')
class TestOrder {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column(() => TestOrderCustomFields) customFields!: TestOrderCustomFields;
}

@Index('idx_reservation_expiry_test_active_line_location', ['orderLineId', 'stockLocationId'], {
    unique: true,
    where: `"status" = 'active'`,
})
@Entity('reservation_test_reservation')
class TestReservation {
    @PrimaryGeneratedColumn('uuid') id!: string;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) orderLineId!: string;
    @Column({ type: 'varchar' }) productVariantId!: string;
    @Column({ type: 'varchar' }) stockLocationId!: string;
    @Column({ type: 'int' }) quantity!: number;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'timestamp' }) reservedAt!: Date;
    @Column({ type: 'timestamp' }) expiresAt!: Date;
    @Column({ type: 'timestamp', nullable: true }) releasedAt!: Date | null;
    @Column({ type: 'int', default: 1 }) reservationGeneration!: number;
    @Column({ type: 'varchar' }) creationMethod!: string;
    @Column({ type: 'varchar', nullable: true }) confirmedByAdministratorId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) interventionFlaggedAt!: Date | null;
    @Column({ type: 'varchar' }) erpOperationId!: string;
    @Column({ type: 'varchar', nullable: true }) erpReleaseOperationId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) erpConfirmedAt!: Date | null;
}

let realDataSource: DataSource;
let service: ReservationExpiryService;
let connectionShim: TransactionalConnection;
let notificationServiceShim: { send: ReturnType<typeof vi.fn> };
let eventBusShim: { publish: ReturnType<typeof vi.fn> };
// The real cancel flow has its own lock/Postgres tests (order-cancellation.concurrency.test.ts);
// here it is a seam that reports the outcome the sweep must react to.
let cancellationShim: { cancel: ReturnType<typeof vi.fn> };
// The lookup SQL itself runs against real tables in reservation-reminders.int.test.ts.
const managersShim = { ordersWithManager: vi.fn() };
const NOT_CANCELLABLE_PAID = { kind: 'not-cancellable', reason: 'paid' } as const;

const { schema, extra } = testSchemaOptions('reservation_expiry_component');

const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

interface TxContext {
    manager?: EntityManager;
}

// Real Postgres transactions with Test* entities mapped in; ctx carries the open transaction.
function buildConnectionShim(): TransactionalConnection {
    const managerOf = (ctx: TxContext): EntityManager => ctx.manager ?? realDataSource.manager;
    return {
        withTransaction: async (ctx: TxContext, work: (txCtx: TxContext) => Promise<unknown>) =>
            ctx.manager
                ? work(ctx)
                : realDataSource.transaction(manager => work({ ...ctx, manager })),
        getRepository: (ctx: TxContext, entity: unknown) => {
            const manager = managerOf(ctx);
            if (entity === Reservation) return manager.getRepository(TestReservation);
            if (entity === Order) return manager.getRepository(TestOrder);
            if (typeof entity === 'string') {
                return { query: (sql: string, params?: unknown[]) => manager.query(sql, params) };
            }
            return manager.getRepository(entity as never);
        },
    } as unknown as TransactionalConnection;
}

beforeAll(async () => {
    await createTestSchema(schema);
    realDataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [TestOrder, TestReservation, OrderStatusReference],
        synchronize: true,
    });
    await realDataSource.initialize();
    await realDataSource.query(
        'CREATE TABLE reservation_term_request ("orderId" varchar, kind varchar, status varchar)',
    );
    await seedTestOrderStatuses((sql, params) => realDataSource.query(sql, params));

    connectionShim = buildConnectionShim();

    // RequestContextService/NotificationService/EventBus are covered by their own plugins'
    // tests — this file is only about the real-Postgres transaction/concurrency behavior.
    const requestContextServiceShim = { create: async () => ({}) };
    notificationServiceShim = { send: vi.fn(async () => ({})) };
    eventBusShim = { publish: vi.fn() };
    cancellationShim = { cancel: vi.fn() };

    const rejectedRelease = new RejectedOrderReleaseService(
        connectionShim,
        requestContextServiceShim as never,
        notificationServiceShim as never,
        eventBusShim as never,
        new ReservationSettings({}),
    );
    service = new ReservationExpiryService(
        connectionShim,
        requestContextServiceShim as never,
        notificationServiceShim as never,
        cancellationShim as never,
        rejectedRelease,
        { expireDueSoft: async () => 0 } as never,
        new ReservationSettings({}),
        managersShim as never,
    );
});

afterAll(async () => {
    await realDataSource.destroy();
    await dropTestSchema(schema);
});

beforeEach(async () => {
    await realDataSource.query(
        'TRUNCATE TABLE reservation_test_reservation, reservation_test_order CASCADE',
    );
    notificationServiceShim.send.mockClear();
    eventBusShim.publish.mockClear();
    cancellationShim.cancel.mockReset();
    cancellationShim.cancel.mockResolvedValue(NOT_CANCELLABLE_PAID);
    managersShim.ordersWithManager.mockReset();
    managersShim.ordersWithManager.mockResolvedValue(new Set());
});

async function seedOrder(
    reservationState: string,
    extra: Partial<TestOrderCustomFields> = {},
): Promise<TestOrder> {
    return realDataSource
        .getRepository(TestOrder)
        .save({ customFields: { reservationState, ...extra } });
}

function dueReservation(overrides: Partial<TestReservation>): Partial<TestReservation> {
    return {
        orderLineId: crypto.randomUUID(),
        productVariantId: 'variant-1',
        stockLocationId: 'location-1',
        quantity: 1,
        status: 'active',
        reservedAt: new Date(Date.now() - 60_000),
        expiresAt: new Date(Date.now() - 1_000),
        reservationGeneration: 1,
        confirmedByAdministratorId: null,
        interventionFlaggedAt: null,
        erpOperationId: crypto.randomUUID(),
        erpReleaseOperationId: null,
        erpConfirmedAt: null,
        ...overrides,
    };
}

describe('ReservationExpiryService.expireDueReservations (component, real Postgres)', () => {
    it('cancels a due non-prepaid order through the cancellation service, at the deadline mode', async () => {
        cancellationShim.cancel.mockResolvedValue({ kind: 'cancelled', eventSent: false });
        const order = await seedOrder('RESERVED');
        await realDataSource
            .getRepository(TestReservation)
            .save(dueReservation({ orderId: order.id, creationMethod: 'manual' }));

        const count = await service.expireDueReservations();

        expect(count).toBe(1);
        expect(cancellationShim.cancel).toHaveBeenCalledWith(
            expect.anything(),
            order.id,
            'reserve-expired',
            {
                requestRegistered: false,
                reserveDueBy: expect.any(Date),
                extensionHeldAfter: expect.any(Date),
            },
        );
        const reloadedOrder = await realDataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(reloadedOrder.customFields.reservationState).toBe('RESERVED');
    });

    it('leaves a registered order to the ERP and flags it for staff only after the grace period', async () => {
        cancellationShim.cancel.mockResolvedValue({ kind: 'left-to-erp' });
        const order = await seedOrder('RESERVED');
        await realDataSource.getRepository(TestReservation).save(
            dueReservation({
                orderId: order.id,
                creationMethod: 'manual',
                expiresAt: new Date(Date.now() - 60_000),
            }),
        );

        expect(await service.expireDueReservations()).toBe(0);
        expect(notificationServiceShim.send).not.toHaveBeenCalled();

        await realDataSource
            .getRepository(TestReservation)
            .update(
                { status: 'active' },
                { expiresAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) },
            );
        await service.expireDueReservations();
        expect(notificationServiceShim.send).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ sourceType: 'reservation-erp-owned' }),
        );
        const reservation = await realDataSource.getRepository(TestReservation).find();
        expect(reservation[0]?.status).toBe('active');
        expect(reservation[0]?.interventionFlaggedAt).not.toBeNull();

        cancellationShim.cancel.mockClear();
        await service.expireDueReservations();
        expect(cancellationShim.cancel).not.toHaveBeenCalled();
    });

    it('falls back to the confirmation queue when the order cannot be cancelled automatically: expires and flips the state, atomically', async () => {
        const order = await seedOrder('RESERVED');
        await realDataSource
            .getRepository(TestReservation)
            .save(dueReservation({ orderId: order.id, creationMethod: 'manual' }));

        const expiredCount = await service.expireDueReservations();

        expect(expiredCount).toBe(1);
        const reservation = await realDataSource.getRepository(TestReservation).find();
        expect(reservation[0]?.status).toBe('expired');
        const reloadedOrder = await realDataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(reloadedOrder.customFields.reservationState).toBe('AWAITING_CONFIRMATION');
    });

    it('leaves a not-yet-due reservation and its order untouched', async () => {
        const order = await seedOrder('RESERVED');
        await realDataSource.getRepository(TestReservation).save(
            dueReservation({
                orderId: order.id,
                creationMethod: 'manual',
                expiresAt: new Date(Date.now() + 60_000),
            }),
        );

        const expiredCount = await service.expireDueReservations();

        expect(expiredCount).toBe(0);
        const reservation = await realDataSource.getRepository(TestReservation).find();
        expect(reservation[0]?.status).toBe('active');
        const reloadedOrder = await realDataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(reloadedOrder.customFields.reservationState).toBe('RESERVED');
    });

    it('never auto-releases an auto-prepaid reservation — flags it once for manual intervention', async () => {
        const order = await seedOrder('RESERVED');
        await realDataSource
            .getRepository(TestReservation)
            .save(dueReservation({ orderId: order.id, creationMethod: 'auto-prepaid' }));

        const firstRun = await service.expireDueReservations();
        expect(firstRun).toBe(1);

        const afterFirst = await realDataSource.getRepository(TestReservation).find();
        expect(afterFirst[0]?.status).toBe('active');
        expect(afterFirst[0]?.interventionFlaggedAt).not.toBeNull();
        const orderAfterFirst = await realDataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(orderAfterFirst.customFields.reservationState).toBe('RESERVED');

        // Re-running the sweep on an already-flagged row is a safe no-op — mirrors the "safe
        // repeat sweep" requirement from docs/testing-patterns.md's Retry and recovery pattern.
        const secondRun = await service.expireDueReservations();
        expect(secondRun).toBe(0);
    });

    it('a failed manager lookup keeps the sweep going and leaves the prepaid row for the next one', async () => {
        managersShim.ordersWithManager.mockImplementationOnce(async (ctx: TxContext) =>
            connectionShim.getRepository(ctx as never, 'Channel' as never).query('SELECT 1/0'),
        );
        const prepaidOrder = await seedOrder('RESERVED');
        const manualOrder = await seedOrder('RESERVED');
        const repo = realDataSource.getRepository(TestReservation);
        await repo.save(
            dueReservation({ orderId: prepaidOrder.id, creationMethod: 'auto-prepaid' }),
        );
        await repo.save(dueReservation({ orderId: manualOrder.id, creationMethod: 'manual' }));

        expect(await service.expireDueReservations()).toBe(1);

        const prepaid = (): Promise<TestReservation> =>
            repo.findOneByOrFail({ orderId: prepaidOrder.id });
        expect((await prepaid()).interventionFlaggedAt).toBeNull();
        expect((await repo.findOneByOrFail({ orderId: manualOrder.id })).status).toBe('expired');
        expect(notificationServiceShim.send).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ sourceType: 'reservation-intervention' }),
        );

        managersShim.ordersWithManager.mockResolvedValue(new Set([prepaidOrder.id]));
        expect(await service.expireDueReservations()).toBe(1);
        expect((await prepaid()).interventionFlaggedAt).not.toBeNull();
        expect((await prepaid()).status).toBe('active');
    });

    it('two concurrent sweeps over the same due row end in one consistent state', async () => {
        const order = await seedOrder('RESERVED');
        await realDataSource
            .getRepository(TestReservation)
            .save(dueReservation({ orderId: order.id, creationMethod: 'manual' }));

        await Promise.all([service.expireDueReservations(), service.expireDueReservations()]);

        // The cancel step runs outside the sweep transaction and is idempotent under the order
        // lock, so both sweeps may reach it; the end state is what must be single.
        const reservation = await realDataSource.getRepository(TestReservation).find();
        expect(reservation).toHaveLength(1);
        expect(reservation[0]?.status).toBe('expired');
        const reloadedOrder = await realDataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(reloadedOrder.customFields.reservationState).toBe('AWAITING_CONFIRMATION');
    });

    // #209: this write used to spread a stale customFields snapshot, erasing a concurrent
    // writer's erpStatus key — both writers' keys must survive.
    it('survives a concurrent erpStatus write touching a different customFields key on the same order', async () => {
        const order = await seedOrder('RESERVED', { erpStatus: 'PENDING' });
        await realDataSource
            .getRepository(TestReservation)
            .save(dueReservation({ orderId: order.id, creationMethod: 'manual' }));

        await Promise.all([
            service.expireDueReservations(),
            realDataSource
                .getRepository(TestOrder)
                .update(order.id, { customFields: { erpStatus: 'CONFIRMED' } }),
        ]);

        const reloadedOrder = await realDataSource
            .getRepository(TestOrder)
            .findOneByOrFail({ id: order.id });
        expect(reloadedOrder.customFields.reservationState).toBe('AWAITING_CONFIRMATION');
        expect(reloadedOrder.customFields.erpStatus).toBe('CONFIRMED');
    });

    // issue #204: the ERP-rejection timeout is independent of the reservation's own TTL —
    // this reservation isn't due by expiresAt at all, only by its order's REJECTED deadline.
    describe('REJECTED-order timeout (issue #204)', () => {
        async function seedRejectedOrder(rejectedDaysAgo: number): Promise<TestOrder> {
            return seedOrder('RESERVED', {
                erpStatus: 'REJECTED',
                erpStatusAt: new Date(Date.now() - rejectedDaysAgo * 24 * 60 * 60 * 1000),
            });
        }

        it('notifies and releases a reservation once its order has been REJECTED past the deadline', async () => {
            const order = await seedRejectedOrder(8);
            await realDataSource.getRepository(TestReservation).save(
                dueReservation({
                    orderId: order.id,
                    creationMethod: 'manual',
                    expiresAt: new Date(Date.now() + 60_000),
                }),
            );

            const count = await service.expireDueReservations();

            expect(count).toBe(1);
            expect(notificationServiceShim.send).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({ sourceType: 'reservation-rejected-release' }),
            );
            expect(eventBusShim.publish).toHaveBeenCalledTimes(1);
            const reservation = await realDataSource.getRepository(TestReservation).find();
            expect(reservation[0]?.status).toBe('released');
            expect(reservation[0]?.releasedAt).not.toBeNull();
            expect(reservation[0]?.erpReleaseOperationId).not.toBeNull();
            const reloadedOrder = await realDataSource
                .getRepository(TestOrder)
                .findOneByOrFail({ id: order.id });
            expect(reloadedOrder.customFields.reservationState).toBe('RELEASED');
        });

        it('leaves a REJECTED order alone before its own deadline', async () => {
            const order = await seedRejectedOrder(1);
            await realDataSource.getRepository(TestReservation).save(
                dueReservation({
                    orderId: order.id,
                    creationMethod: 'manual',
                    expiresAt: new Date(Date.now() + 60_000),
                }),
            );

            const count = await service.expireDueReservations();

            expect(count).toBe(0);
            const reservation = await realDataSource.getRepository(TestReservation).find();
            expect(reservation[0]?.status).toBe('active');
        });

        it('a reservation that is both TTL-due and REJECTED-due is released, never double-processed', async () => {
            const order = await seedRejectedOrder(8);
            await realDataSource
                .getRepository(TestReservation)
                .save(dueReservation({ orderId: order.id, creationMethod: 'manual' }));

            const count = await service.expireDueReservations();

            expect(count).toBe(1);
            const reservation = await realDataSource.getRepository(TestReservation).find();
            expect(reservation).toHaveLength(1);
            expect(reservation[0]?.status).toBe('released');
        });

        it('two concurrent sweeps over the same REJECTED-due row release it exactly once, with exactly one notification and one event', async () => {
            const order = await seedRejectedOrder(8);
            await realDataSource.getRepository(TestReservation).save(
                dueReservation({
                    orderId: order.id,
                    creationMethod: 'manual',
                    expiresAt: new Date(Date.now() + 60_000),
                }),
            );

            const [countA, countB] = await Promise.all([
                service.expireDueReservations(),
                service.expireDueReservations(),
            ]);

            // SKIP LOCKED means the loser sees no due rows at all, so its NotificationService.create
            // and EventBus.publish calls below must never fire for this row — not just the end state.
            expect([countA, countB].sort()).toEqual([0, 1]);
            const reservation = await realDataSource.getRepository(TestReservation).find();
            expect(reservation).toHaveLength(1);
            expect(reservation[0]?.status).toBe('released');
            const reloadedOrder = await realDataSource
                .getRepository(TestOrder)
                .findOneByOrFail({ id: order.id });
            expect(reloadedOrder.customFields.reservationState).toBe('RELEASED');
            expect(notificationServiceShim.send).toHaveBeenCalledTimes(1);
            expect(notificationServiceShim.send).toHaveBeenCalledWith(
                expect.anything(),
                expect.objectContaining({ sourceType: 'reservation-rejected-release' }),
            );
            expect(eventBusShim.publish).toHaveBeenCalledTimes(1);
        });

        it('leaves an order that left REJECTED between the candidate list and the lock untouched', async () => {
            const order = await seedRejectedOrder(8);
            await realDataSource.getRepository(TestReservation).save(
                dueReservation({
                    orderId: order.id,
                    creationMethod: 'manual',
                    expiresAt: new Date(Date.now() + 60_000),
                }),
            );

            const holder = withOrderCancelLocks(
                connectionShim,
                {} as RequestContext,
                order.id,
                async txCtx => {
                    await sleep(150);
                    await (txCtx as unknown as TxContext)
                        .manager!.getRepository(TestOrder)
                        .update(order.id, { customFields: { erpStatus: 'CONFIRMED' } });
                },
            );
            await sleep(40);
            const count = await service.expireDueReservations();
            await holder;

            expect(count).toBe(0);
            const reservation = await realDataSource.getRepository(TestReservation).find();
            expect(reservation[0]?.status).toBe('active');
            const reloadedOrder = await realDataSource
                .getRepository(TestOrder)
                .findOneByOrFail({ id: order.id });
            expect(reloadedOrder.customFields.reservationState).toBe('RESERVED');
            expect(eventBusShim.publish).not.toHaveBeenCalled();
            expect(notificationServiceShim.send).not.toHaveBeenCalled();
        });

        it('a sweep racing a cancel takes the same locks in the same order: no deadlock, one winner', async () => {
            for (let round = 0; round < 5; round++) {
                const order = await seedRejectedOrder(8);
                await realDataSource.getRepository(TestReservation).save(
                    dueReservation({
                        orderId: order.id,
                        creationMethod: 'manual',
                        expiresAt: new Date(Date.now() + 60_000),
                    }),
                );
                const cancel = withOrderCancelLocks(
                    connectionShim,
                    {} as RequestContext,
                    order.id,
                    async txCtx => {
                        const manager = (txCtx as unknown as TxContext).manager!;
                        await manager
                            .getRepository(TestReservation)
                            .update({ orderId: order.id }, { status: 'released' });
                        await sleep(30);
                        await manager
                            .getRepository(TestOrder)
                            .update(order.id, { customFields: { reservationState: 'RELEASED' } });
                    },
                );

                const results = await Promise.allSettled([service.expireDueReservations(), cancel]);

                expect(results.map(r => r.status)).toEqual(['fulfilled', 'fulfilled']);
                const rows = await realDataSource
                    .getRepository(TestReservation)
                    .find({ where: { orderId: order.id } });
                expect(rows.map(r => r.status)).toEqual(['released']);
            }
        });
    });

    it('sweeps more due rows than one batch: flagged rows stay active, later rows are not starved', async () => {
        cancellationShim.cancel.mockResolvedValue({ kind: 'cancelled', eventSent: false });
        const repo = realDataSource.getRepository(TestReservation);
        const flaggedOrder = await seedOrder('RESERVED');
        const flaggedRows = Array.from({ length: 250 }, () =>
            dueReservation({
                orderId: flaggedOrder.id,
                creationMethod: 'auto-prepaid',
                interventionFlaggedAt: new Date(),
            }),
        );
        const prepaidRows = Array.from({ length: 250 }, () =>
            dueReservation({ orderId: flaggedOrder.id, creationMethod: 'auto-prepaid' }),
        );
        const manualOrder = await seedOrder('RESERVED');
        const manualRows = Array.from({ length: 250 }, () =>
            dueReservation({ orderId: manualOrder.id, creationMethod: 'manual' }),
        );
        await repo.save([...flaggedRows, ...prepaidRows, ...manualRows], { chunk: 100 });

        const count = await service.expireDueReservations();

        expect(count).toBe(250 + 250);
        expect(notificationServiceShim.send).toHaveBeenCalledTimes(250);
        expect(cancellationShim.cancel).toHaveBeenCalledWith(
            expect.anything(),
            manualOrder.id,
            'reserve-expired',
            expect.anything(),
        );
        expect(await repo.countBy({ status: 'active' })).toBe(750);
        await service.expireDueReservations();
        expect(notificationServiceShim.send).toHaveBeenCalledTimes(250);
    });
});
