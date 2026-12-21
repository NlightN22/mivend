import { describe, expect, it, vi } from 'vitest';
import { ConfigService, CollectionService, Logger, TransactionalConnection } from '@vendure/core';

import { failLostJobs } from '../../lost-sweep-recovery';
import { createCollectionFiltersRecomputeTask } from '../../collection-filters-recompute.scheduled-task';
import { COLLECTION_FILTERS_FULL_SWEEP_MS, COLLECTION_FILTERS_SWEEP_STALE_MS } from '../../types';
import type { ErpIntegrationPluginOptions } from '../../types';

vi.mock('../../lost-sweep-recovery', () => ({ failLostJobs: vi.fn().mockResolvedValue([]) }));

// A strategy shaped enough to satisfy isInspectableJobQueueStrategy's own duck-typing check
// (findOne/findMany/findManyById/removeSettledJobs all present).
function makeInjector(
    triggerApplyFiltersJob: ReturnType<typeof vi.fn>,
    findMany: ReturnType<typeof vi.fn>,
    connection: unknown = {},
): { get: (token: unknown) => unknown } {
    const services = new Map<unknown, unknown>([
        [
            ConfigService,
            {
                jobQueueOptions: {
                    jobQueueStrategy: {
                        findOne: vi.fn(),
                        findMany,
                        findManyById: vi.fn(),
                        removeSettledJobs: vi.fn(),
                    },
                },
            },
        ],
        [CollectionService, { triggerApplyFiltersJob }],
        [TransactionalConnection, connection],
    ]);
    return { get: (token: unknown) => services.get(token) };
}

function makeOptions(
    instanceType: 'central' | 'branch',
    kafkaEnabled = true,
): ErpIntegrationPluginOptions {
    return {
        instanceType,
        kafkaEnabled,
        kafka: { brokers: ['x'], clientId: 'x' },
        kafkaConsumer: {
            brokers: ['x'],
            clientId: 'x',
            groupId: 'x',
            topics: {
                category: 'c',
                organization: 'o',
                warehouse: 'w',
                'price-type': 'pt',
                product: 'p',
                offer: 'of',
                price: 'pr',
                stock: 's',
                'storage-location': 'sl',
                'stock-organization': 'so',
                unit: 'unit',
                manufacturer: 'manufacturer',
                region: 'region',
                'legal-form': 'legal-form',
                'counterparty-contact': 'counterparty-contact',
                'counterparty-group': 'counterparty-group',
                'employee-manager': 'employee-manager',
                'product-group': 'product-group',
                'point-of-sale-type': 'point-of-sale-type',
                setting: 'setting',
                bank: 'bank',
                'bank-account': 'bank-account',
                'product-photo': 'product-photo',
                'contract-file': 'contract-file',
                'order-registration-result': 'orr',
                'order-changed': 'oc',
                'order-cancel-result': 'ocr',
                department: 'dept',
                counterparty: 'cp',
                'counterparty-credit-balance': 'cpcb',
                user: 'usr',
                'promo-rule': 'pr2',
                'vat-rate': 'vr2',
                'point-of-sale': 'pos2',
                contract: 'contract2',
                'discount-setup': 'dr2',
                'granted-discount': 'gd2',
                'retro-bonus-setup': 'rbr2',
                'granted-retro-bonus': 'grb2',
                position: 'pos3',
                'settlement-document': 'sdoc',
                'settlement-balance': 'sbal',
                'settlement-document-type': 'sdtype',
                'order-status': 'ostat',
                'customer-claim': 'x-customer-claim',
                'sales-correction': 'x-sales-correction',
                'order-correction': 'x-order-correction',
                'goods-and-services-sale': 'x-goods-and-services-sale',
                'customer-goods-return': 'x-customer-goods-return',
                'customer-order-closing': 'x-customer-order-closing',
                'customer-proforma-invoice': 'x-customer-proforma-invoice',
                'issued-vat-invoice': 'x-issued-vat-invoice',
                'incoming-payment-order': 'x-incoming-payment-order',
                'cash-receipt-order': 'x-cash-receipt-order',
                'customer-card-payment': 'x-customer-card-payment',
                'debt-correction': 'x-debt-correction',
                'warehouse-order': 'x-warehouse-order',
                'tl-warehouse-work-result': 'x-tl-warehouse-work-result',
                'order-change-result': 'erp.order.events.v1',
                'order-state': 'erp.order-state.events.v1',
                currency: 'erp.currency.events.v1',
                'contact-info': 'erp.contact-info.events.v1',
                'property-values': 'erp.property-values.events.v1',
                'object-property': 'erp.object-property.events.v1',
                'object-property-value': 'erp.object-property-value.events.v1',
                'multiple-property-value': 'erp.multiple-property-value.events.v1',
                individual: 'erp.individual.events.v1',
                'contact-person': 'erp.contact-person.events.v1',
                'personal-contact': 'erp.personal-contact.events.v1',
                'rebate-settlement': 'erp.rebate-settlement.events.v1',
            },
        },
        schemaRegistry: { url: 'http://x' },
    };
}

// Calls config.execute() directly, skipping ScheduledTask.execute(), which builds scheduledContext
// itself; that wrapper's context setup is Vendure core's own, already tested.
describe('createCollectionFiltersRecomputeTask', () => {
    it('skips on a branch instance', async () => {
        const triggerApplyFiltersJob = vi.fn();
        const task = createCollectionFiltersRecomputeTask(makeOptions('branch'));
        const result = await task.options.execute({
            injector: { get: () => ({ triggerApplyFiltersJob }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(triggerApplyFiltersJob).not.toHaveBeenCalled();
    });

    it('skips when kafkaEnabled is false, even on a central instance', async () => {
        const triggerApplyFiltersJob = vi.fn();
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', false));
        const result = await task.options.execute({
            injector: { get: () => ({ triggerApplyFiltersJob }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(triggerApplyFiltersJob).not.toHaveBeenCalled();
    });

    it('triggers exactly one batched recompute when no previous sweep is still unsettled', async () => {
        const triggerApplyFiltersJob = vi.fn().mockResolvedValue(undefined);
        const findMany = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
        const scheduledContext = { fake: 'ctx' };
        const result = await task.options.execute({
            injector: makeInjector(triggerApplyFiltersJob, findMany) as never,
            scheduledContext: scheduledContext as never,
            params: {},
        });
        expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({
                filter: expect.objectContaining({
                    queueName: { eq: 'apply-collection-filters' },
                    isSettled: { eq: false },
                }),
            }),
        );
        expect(triggerApplyFiltersJob).toHaveBeenCalledTimes(1);
        expect(triggerApplyFiltersJob).toHaveBeenCalledWith(scheduledContext);
        expect(result).toEqual({ triggered: true });
    });

    // apply-collection-filters is not idempotent: overlapping runs collide on the junction table
    // Sweeps can outlast the interval (~44 min vs 3 min), so runs must never overlap.
    it('skips triggering a new sweep while a previous one has not settled yet', async () => {
        const triggerApplyFiltersJob = vi.fn();
        const findMany = vi.fn().mockResolvedValue({ items: [{ id: 'job-1' }], totalItems: 1 });
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
        const result = await task.options.execute({
            injector: makeInjector(triggerApplyFiltersJob, findMany) as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(triggerApplyFiltersJob).not.toHaveBeenCalled();
        expect(result).toEqual({ skipped: true, reason: 'previous sweep still running' });
    });

    // Prod incident: a job lost to a worker restart stayed RUNNING for days and blocked every sweep.
    it('only counts unsettled sweeps created within the stale window', async () => {
        const findMany = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
        vi.useFakeTimers({ toFake: ['Date'] });
        const before = Date.now();
        try {
            await task.options.execute({
                injector: makeInjector(vi.fn(), findMany) as never,
                scheduledContext: {} as never,
                params: {},
            });
        } finally {
            vi.useRealTimers();
        }
        const { after } = findMany.mock.calls[0][0].filter.createdAt as { after: Date };
        expect(before - after.getTime()).toBe(COLLECTION_FILTERS_SWEEP_STALE_MS);
    });

    it('fails the jobs an earlier process left RUNNING, says so, and sweeps in the same tick', async () => {
        const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
        vi.mocked(failLostJobs).mockResolvedValueOnce(['40964']);
        const triggerApplyFiltersJob = vi.fn().mockResolvedValue(undefined);
        const findMany = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
        const before = Date.now();
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
        const result = await task.options.execute({
            injector: makeInjector(triggerApplyFiltersJob, findMany) as never,
            scheduledContext: {} as never,
            params: {},
        });
        const [, , queue, startedBefore] = vi.mocked(failLostJobs).mock.calls.at(-1)!;
        expect(queue).toBe('apply-collection-filters');
        expect(startedBefore.getTime()).toBeLessThanOrEqual(before);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('40964'), expect.anything());
        expect(result).toEqual({ triggered: true });
        warn.mockRestore();
    });

    it('logs a stale unsettled job and still triggers the sweep', async () => {
        const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
        const triggerApplyFiltersJob = vi.fn().mockResolvedValue(undefined);
        const findMany = vi
            .fn()
            .mockResolvedValueOnce({ items: [], totalItems: 0 })
            .mockResolvedValueOnce({
                items: [{ id: 'job-old', createdAt: new Date('2026-10-29T07:06:00Z') }],
                totalItems: 1,
            })
            .mockResolvedValue({ items: [], totalItems: 0 });
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
        const result = await task.options.execute({
            injector: makeInjector(triggerApplyFiltersJob, findMany) as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('job-old'), expect.anything());
        expect(triggerApplyFiltersJob).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ triggered: true });
        warn.mockRestore();
    });

    it('triggers anyway if the job queue strategy is not inspectable (no findMany etc.)', async () => {
        const triggerApplyFiltersJob = vi.fn().mockResolvedValue(undefined);
        const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
        const services = new Map<unknown, unknown>([
            [ConfigService, { jobQueueOptions: { jobQueueStrategy: {} } }],
            [CollectionService, { triggerApplyFiltersJob }],
        ]);
        const result = await task.options.execute({
            injector: { get: (token: unknown) => services.get(token) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(triggerApplyFiltersJob).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ triggered: true });
    });

    describe('skipping a sweep when nothing changed', () => {
        const run = async (
            lastSweepAgeMs: number | null,
            changed: boolean,
        ): Promise<{ result: unknown; trigger: ReturnType<typeof vi.fn> }> => {
            const trigger = vi.fn().mockResolvedValue(undefined);
            const findMany = vi.fn().mockImplementation(async ({ filter }) => {
                const done = filter.state !== undefined && lastSweepAgeMs !== null;
                return done
                    ? {
                          items: [{ createdAt: new Date(Date.now() - lastSweepAgeMs!) }],
                          totalItems: 1,
                      }
                    : { items: [], totalItems: 0 };
            });
            const query = vi.fn().mockResolvedValue([{ changed }]);
            const connection = { getRepository: () => ({ query }) };
            const task = createCollectionFiltersRecomputeTask(makeOptions('central', true));
            const result = await task.options.execute({
                injector: makeInjector(trigger, findMany, connection) as never,
                scheduledContext: {} as never,
                params: {},
            });
            return { result, trigger };
        };

        it('skips when the last sweep is recent and no product data changed', async () => {
            const { result, trigger } = await run(60_000, false);
            expect(trigger).not.toHaveBeenCalled();
            expect(result).toEqual({
                skipped: true,
                reason: 'nothing changed since the last sweep',
            });
        });

        it('sweeps when product data changed since the last sweep', async () => {
            const { result, trigger } = await run(60_000, true);
            expect(trigger).toHaveBeenCalledTimes(1);
            expect(result).toEqual({ triggered: true });
        });

        it('sweeps anyway once the last sweep is older than the full sweep interval', async () => {
            const { trigger } = await run(COLLECTION_FILTERS_FULL_SWEEP_MS + 1000, false);
            expect(trigger).toHaveBeenCalledTimes(1);
        });

        it('sweeps when no sweep ever completed', async () => {
            const { trigger } = await run(null, false);
            expect(trigger).toHaveBeenCalledTimes(1);
        });
    });
});
