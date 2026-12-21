import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import type { Repository } from 'typeorm';
import type { RequestContext } from '@vendure/core';
import {
    createTestSchema,
    dropTestSchema,
    testDataSourceConnectionOptions,
    testSchemaOptions,
    createTestConnection,
    testRequestContext,
} from 'shared';
import { testRequestContextService } from '../../test-request-context-service';

import { IntegrationOutboxEntry } from '../../../entities/integration-outbox-entry.entity';
import { IntegrationOutboxProcessorService } from '../../../integration-outbox-processor.service';
import { IntegrationOutboxRecoveryService } from '../../../integration-outbox-recovery.service';
import { IntegrationOutboxService } from '../../../integration-outbox.service';
import { OUTBOUND_EVENT_TYPES } from '../../../outbound-event-types';
import { OutboundGateway, outboundSend, outboundSkip } from '../../../outbound-gateway';
import type { OrderSubmittedPayload } from '../../../schemas/order-submitted.schema';
import type { OutboundBuildResult } from '../../../outbound-gateway';

// Recovery of the two non-success outbox states on real Postgres: requeue of `failed`, rebuild of
// `skipped`, including the concurrent-rebuild race (docs/concurrency.md).
let dataSource: DataSource;
let recovery: IntegrationOutboxRecoveryService;
const build = vi.fn<() => Promise<OutboundBuildResult>>();
const publish = vi.fn();
const ctx = {} as RequestContext;
const subject = { orderId: 'order-1', orderCode: 'ORD-1' };

const { schema, extra } = testSchemaOptions('erp_integration_outbox_recovery');
const repo = (): Repository<IntegrationOutboxEntry> =>
    dataSource.getRepository(IntegrationOutboxEntry);

beforeAll(async () => {
    await createTestSchema(schema);
    dataSource = new DataSource({
        type: 'postgres',
        ...testDataSourceConnectionOptions(),
        schema,
        extra,
        entities: [IntegrationOutboxEntry],
        synchronize: true,
    });
    await dataSource.initialize();
    recovery = new IntegrationOutboxRecoveryService(
        createTestConnection(dataSource),
        new IntegrationOutboxService(createTestConnection(dataSource)),
        {
            build,
        } as never,
        {} as never,
        {} as never,
    );
});

afterEach(async () => {
    await repo().clear();
    build.mockReset();
    publish.mockReset();
});

afterAll(async () => {
    await dataSource.destroy();
    await dropTestSchema(schema);
});

async function insertRow(
    overrides: Partial<IntegrationOutboxEntry>,
): Promise<IntegrationOutboxEntry> {
    return repo().save(
        repo().create({
            eventId: randomUUID(),
            eventType: 'order.confirmed',
            payload: subject,
            status: 'pending',
            retryCount: 0,
            ...overrides,
        }),
    );
}

describe('requeueFailed', () => {
    it('returns failed rows to pending with a fresh retry state, touching nothing else', async () => {
        const failed = await insertRow({
            status: 'failed',
            retryCount: 9,
            firstFailedAt: new Date(),
            lastError: 'broker down',
        });
        const published = await insertRow({ status: 'published' });

        const moved = await recovery.requeueFailed(testRequestContext, [failed.id, published.id]);

        expect(moved).toBe(1);
        const reloaded = await repo().findOneByOrFail({ id: failed.id });
        expect(reloaded).toMatchObject({ status: 'pending', retryCount: 0, firstFailedAt: null });
        expect((await repo().findOneByOrFail({ id: published.id })).status).toBe('published');
    });

    it('a requeued row is published by the next sweep exactly once', async () => {
        publish.mockResolvedValue(undefined);
        const failed = await insertRow({ status: 'failed' });
        await recovery.requeueFailed(testRequestContext, [failed.id]);

        const processor = new IntegrationOutboxProcessorService(
            createTestConnection(dataSource),
            { publish } as never,
            testRequestContextService,
        );
        await processor.processPendingBatch();
        await processor.processPendingBatch();

        expect(publish).toHaveBeenCalledTimes(1);
        expect((await repo().findOneByOrFail({ id: failed.id })).status).toBe('published');
    });
});

describe('rebuildSkipped racing the live enqueue', () => {
    it('a live enqueue and a rebuild of the same order produce exactly one pending row', async () => {
        const gateway = new OutboundGateway(
            createTestConnection(dataSource),
            new IntegrationOutboxService(createTestConnection(dataSource)),
        );
        const skipped = await insertRow({ status: 'skipped', lastError: 'held' });
        build.mockResolvedValue(outboundSend([{ payload: { ...subject, rebuilt: true } }]));

        const live = gateway.enqueue(testRequestContext, {
            eventType: 'order.confirmed',
            subject,
            lockKey: `reserve-order:${subject.orderId}`,
            build: async txCtx => {
                const sent = await gateway.hasActiveEntry(
                    txCtx,
                    'order.confirmed',
                    subject.orderId,
                );
                await new Promise(r => setTimeout(r, 300));
                return sent
                    ? outboundSkip('already submitted')
                    : outboundSend([{ payload: subject }]);
            },
        });
        await new Promise(r => setTimeout(r, 50));
        const rebuilt = recovery.rebuildSkipped(ctx, skipped.id);
        await Promise.all([live, rebuilt]);

        expect(await repo().count({ where: { status: 'pending' } })).toBe(1);
        expect((await repo().findOneByOrFail({ id: skipped.id })).status).toBe('resolved');
    });
});

describe('rebuildSkipped', () => {
    it('queues the rebuilt event and resolves the skipped row', async () => {
        const skipped = await insertRow({ status: 'skipped', lastError: 'no organizationId' });
        build.mockResolvedValue(outboundSend([{ payload: { ...subject, rebuilt: true } }]));

        expect(await recovery.rebuildSkipped(ctx, skipped.id)).toBe('queued');

        expect((await repo().findOneByOrFail({ id: skipped.id })).status).toBe('resolved');
        const pending = await repo().find({ where: { status: 'pending' } });
        expect(pending).toHaveLength(1);
        expect(pending[0].payload).toMatchObject({ rebuilt: true });
    });

    it('stays skipped, with the new reason, when the cause is not fixed', async () => {
        const skipped = await insertRow({ status: 'skipped', lastError: 'old reason' });
        build.mockResolvedValue(outboundSkip('still no organizationId'));

        expect(await recovery.rebuildSkipped(ctx, skipped.id)).toBe('still-skipped');

        expect(await repo().findOneByOrFail({ id: skipped.id })).toMatchObject({
            status: 'skipped',
            lastError: 'still no organizationId',
        });
        expect(await repo().count()).toBe(1);
    });

    it('does not rebuild when the order was already sent by another row', async () => {
        const skipped = await insertRow({ status: 'skipped' });
        await insertRow({ status: 'published', payload: { ...subject, extra: 1 } });

        expect(await recovery.rebuildSkipped(ctx, skipped.id)).toBe('already-sent');

        expect(build).not.toHaveBeenCalled();
        expect((await repo().findOneByOrFail({ id: skipped.id })).status).toBe('resolved');
    });

    it('matches an already-sent event by the registry subject key against the real payload shape', async () => {
        const subjectKey: keyof OrderSubmittedPayload =
            OUTBOUND_EVENT_TYPES['order.confirmed'].subjectKey;
        const realPayload: OrderSubmittedPayload = {
            type: 'confirmed',
            reserveUntil: new Date().toISOString(),
            eventId: randomUUID(),
            orderId: 'order-1',
            orderCode: 'ORD-1',
            orderUuid: randomUUID(),
            orderNumber: 'ORD-1',
            organizationId: 'org-1',
            contractId: 'ctr-1',
            customerId: 'cp-1',
            warehouseId: 'wh-1',
            lines: [
                {
                    productId: 'p-1',
                    quantity: 2,
                    priceTypeId: null,
                    lineUuid: randomUUID(),
                    unitPriceWithTax: 50,
                    lineAmountWithTax: 100,
                    taxRatePercent: 20,
                    lineTaxAmount: 17,
                    lineDiscountAmountWithTax: 0,
                },
            ],
            submittedAt: new Date().toISOString(),
            totalWithTax: 100,
            shippingWithTax: 0,
            currencyCode: 'USD',
        };
        expect(realPayload[subjectKey]).toBe(subject.orderId);
        const skipped = await insertRow({ status: 'skipped' });
        await insertRow({
            status: 'published',
            payload: realPayload as unknown as Record<string, unknown>,
        });

        expect(await recovery.rebuildSkipped(ctx, skipped.id)).toBe('already-sent');
    });

    it("does not treat another order's event as already sent", async () => {
        const skipped = await insertRow({ status: 'skipped' });
        await insertRow({
            status: 'published',
            payload: { orderId: 'order-2', orderCode: 'ORD-2' },
        });
        build.mockResolvedValue(outboundSend([{ payload: { orderId: 'order-1' } }]));

        expect(await recovery.rebuildSkipped(ctx, skipped.id)).toBe('queued');
    });

    it('records a builder failure on the skipped row and rethrows it', async () => {
        const skipped = await insertRow({ status: 'skipped', lastError: 'old reason' });
        build.mockRejectedValue(new Error('order lookup failed'));

        await expect(recovery.rebuildSkipped(ctx, skipped.id)).rejects.toThrow(
            'order lookup failed',
        );

        expect(await repo().findOneByOrFail({ id: skipped.id })).toMatchObject({
            status: 'skipped',
            lastError: 'rebuild failed: order lookup failed',
        });
    });

    it('rejects a row that is not skipped', async () => {
        const pending = await insertRow({ status: 'pending' });

        await expect(recovery.rebuildSkipped(ctx, pending.id)).rejects.toThrow('not a skipped row');
    });

    it('two concurrent rebuilds of one skipped row queue the event exactly once', async () => {
        const skipped = await insertRow({ status: 'skipped' });
        build.mockImplementation(async () =>
            outboundSend([{ payload: { ...subject, rebuilt: true } }]),
        );

        const results = await Promise.allSettled([
            recovery.rebuildSkipped(ctx, skipped.id),
            recovery.rebuildSkipped(ctx, skipped.id),
        ]);

        expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
        expect(await repo().count({ where: { status: 'pending' } })).toBe(1);
    });
});
