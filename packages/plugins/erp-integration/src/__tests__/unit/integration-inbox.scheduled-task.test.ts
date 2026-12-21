import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    createIntegrationInboxBulkTask,
    createIntegrationInboxCriticalTask,
    createIntegrationInboxRetentionTask,
    createIntegrationInboxContactTask,
    createIntegrationInboxSalesDocumentTask,
    createIntegrationInboxUserTask,
} from '../../integration-inbox.scheduled-task';
import {
    INBOX_BULK_BATCH_SIZE_DEFAULT,
    INBOX_BULK_STREAMS,
    INBOX_CONTACT_STREAMS,
    INBOX_SALES_DOCUMENT_STREAMS,
    INBOX_BULK_WALL_CLOCK_BUDGET_MS,
    INBOX_CRITICAL_BATCH_SIZE_DEFAULT,
    INBOX_ORDER_REGISTRATION_RESULT_STREAMS,
    INBOX_RETENTION_STATEMENT_TIMEOUT_MS,
    INBOX_RETENTION_WALL_CLOCK_BUDGET_MS,
    INBOX_USER_BATCH_SIZE_DEFAULT,
    INBOX_USER_STREAMS,
} from '../../types';
import type { ErpIntegrationPluginOptions } from '../../types';

function makeOptions(instanceType: 'central' | 'branch'): ErpIntegrationPluginOptions {
    return {
        instanceType,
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
                'order-registration-result': 'erp.order.events.v1',
                'order-changed': 'erp.order.events.v1',
                'order-cancel-result': 'erp.order.events.v1',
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

afterEach(() => {
    vi.restoreAllMocks();
});

// Issue #93: mirrors createReconciliationTask's own gating-test shape.
describe('createIntegrationInboxCriticalTask', () => {
    it('skips on a branch instance', async () => {
        const processPendingBatch = vi.fn();
        const task = createIntegrationInboxCriticalTask(makeOptions('branch'));
        const result = await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(processPendingBatch).not.toHaveBeenCalled();
    });

    it('claims only the critical streams, at the critical batch size, on a central instance', async () => {
        const processPendingBatch = vi
            .fn()
            .mockResolvedValue({ processed: 1, failed: 0, claimed: 1 });
        const task = createIntegrationInboxCriticalTask(makeOptions('central'));
        const result = await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(processPendingBatch).toHaveBeenCalledTimes(1);
        expect(processPendingBatch).toHaveBeenCalledWith(
            [...INBOX_ORDER_REGISTRATION_RESULT_STREAMS],
            INBOX_CRITICAL_BATCH_SIZE_DEFAULT,
        );
        expect(result).toEqual({ processed: 1, failed: 0 });
    });
});

// Own lane for 'user', not merged into the bulk lane: a large 'user' backlog must not starve
// order-registration-result, as 'counterparty' did to 'user' when they shared the bulk lane
describe('createIntegrationInboxUserTask', () => {
    it('skips on a branch instance', async () => {
        const processPendingBatch = vi.fn();
        const task = createIntegrationInboxUserTask(makeOptions('branch'));
        const result = await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(processPendingBatch).not.toHaveBeenCalled();
    });

    it('claims only the user stream, at the user batch size, independent of the critical lane', async () => {
        const processPendingBatch = vi
            .fn()
            .mockResolvedValue({ processed: 1, failed: 0, claimed: 1 });
        const task = createIntegrationInboxUserTask(makeOptions('central'));
        const result = await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(processPendingBatch).toHaveBeenCalledTimes(1);
        expect(processPendingBatch).toHaveBeenCalledWith(
            [...INBOX_USER_STREAMS],
            INBOX_USER_BATCH_SIZE_DEFAULT,
        );
        expect(result).toEqual({ processed: 1, failed: 0 });
    });
});

describe('createIntegrationInboxBulkTask', () => {
    it('skips on a branch instance', async () => {
        const processPendingBatch = vi.fn();
        const task = createIntegrationInboxBulkTask(makeOptions('branch'));
        const result = await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(processPendingBatch).not.toHaveBeenCalled();
    });

    it('reclaims immediately while a batch comes back full, stopping once a batch is partial', async () => {
        const processPendingBatch = vi
            .fn()
            .mockResolvedValueOnce({
                processed: INBOX_BULK_BATCH_SIZE_DEFAULT,
                failed: 0,
                claimed: INBOX_BULK_BATCH_SIZE_DEFAULT,
            })
            .mockResolvedValueOnce({
                processed: INBOX_BULK_BATCH_SIZE_DEFAULT,
                failed: 0,
                claimed: INBOX_BULK_BATCH_SIZE_DEFAULT,
            })
            .mockResolvedValueOnce({ processed: 3, failed: 0, claimed: 3 });
        const task = createIntegrationInboxBulkTask(makeOptions('central'));

        const result = await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });

        expect(processPendingBatch).toHaveBeenCalledTimes(3);
        expect(processPendingBatch).toHaveBeenCalledWith(
            [...INBOX_BULK_STREAMS],
            INBOX_BULK_BATCH_SIZE_DEFAULT,
            expect.any(Number),
        );
        expect(result).toEqual({ processed: 2 * INBOX_BULK_BATCH_SIZE_DEFAULT + 3, failed: 0 });
    });

    // #149: the same deadline this loop checks between batches is also passed into
    // processPendingBatch so it can bound a single slow batch's own internal loop.
    it('passes the same deadline to every call within one execution', async () => {
        let now = 1_000_000;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const processPendingBatch = vi
            .fn()
            .mockResolvedValueOnce({
                processed: INBOX_BULK_BATCH_SIZE_DEFAULT,
                failed: 0,
                claimed: INBOX_BULK_BATCH_SIZE_DEFAULT,
            })
            .mockImplementationOnce(async () => {
                now += 1;
                return { processed: 3, failed: 0, claimed: 3 };
            });
        const task = createIntegrationInboxBulkTask(makeOptions('central'));

        await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });

        const firstDeadline = processPendingBatch.mock.calls[0][2];
        const secondDeadline = processPendingBatch.mock.calls[1][2];
        expect(firstDeadline).toBe(secondDeadline);
    });

    // Bound the reclaim loop by wall-clock even when every batch comes back full: a task that
    // hits the scheduler timeout leaves execute() running orphaned in the background
    it('stops reclaiming once the wall-clock budget is spent, even if the batch is still full', async () => {
        let now = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const processPendingBatch = vi.fn().mockImplementation(async () => {
            now += INBOX_BULK_WALL_CLOCK_BUDGET_MS;
            return {
                processed: INBOX_BULK_BATCH_SIZE_DEFAULT,
                failed: 0,
                claimed: INBOX_BULK_BATCH_SIZE_DEFAULT,
            };
        });
        const task = createIntegrationInboxBulkTask(makeOptions('central'));

        await task.options.execute({
            injector: { get: () => ({ processPendingBatch }) } as never,
            scheduledContext: {} as never,
            params: {},
        });

        // The first call always runs; it alone pushes elapsed time to the budget, so the
        // post-processing budget check stops the loop before a second call.
        expect(processPendingBatch).toHaveBeenCalledTimes(1);
    });
});

// #147: a separate lane, independent of the three claim lanes above — it only calls
// purgeSupersededProcessedRows, never processPendingBatch.
const deleteExpiredTombstones = vi.fn(async () => ({
    deleted: 0,
    finished: true,
    outcome: 'swept' as const,
}));

describe('createIntegrationInboxRetentionTask', () => {
    it('reports rows deleted by the expiry pass after the tombstone pass (#343)', async () => {
        const purgeSupersededProcessedRows = vi
            .fn()
            .mockResolvedValue({ tombstoned: 0, finished: true, outcome: 'swept' });
        const expire = vi
            .fn()
            .mockResolvedValueOnce({ deleted: 5000, finished: false, outcome: 'swept' })
            .mockResolvedValueOnce({ deleted: 12, finished: true, outcome: 'swept' });
        const task = createIntegrationInboxRetentionTask(makeOptions('central'));
        const result = await task.options.execute({
            injector: {
                get: () => ({ purgeSupersededProcessedRows, deleteExpiredTombstones: expire }),
            } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(expire).toHaveBeenCalledTimes(2);
        expect(result).toEqual({ tombstoned: 0, deleted: 5012, slices: 1, outcome: 'swept' });
    });

    it('skips on a branch instance', async () => {
        const purgeSupersededProcessedRows = vi.fn();
        const task = createIntegrationInboxRetentionTask(makeOptions('branch'));
        const result = await task.options.execute({
            injector: {
                get: () => ({ purgeSupersededProcessedRows, deleteExpiredTombstones }),
            } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ skipped: true });
        expect(purgeSupersededProcessedRows).not.toHaveBeenCalled();
    });

    it('tombstones superseded processed rows on a central instance, stopping once the pass over the index is finished', async () => {
        const purgeSupersededProcessedRows = vi
            .fn()
            .mockResolvedValueOnce({ tombstoned: 3, finished: false, outcome: 'swept' })
            .mockResolvedValueOnce({ tombstoned: 0, finished: true, outcome: 'swept' });
        const task = createIntegrationInboxRetentionTask(makeOptions('central'));
        const result = await task.options.execute({
            injector: {
                get: () => ({ purgeSupersededProcessedRows, deleteExpiredTombstones }),
            } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(purgeSupersededProcessedRows).toHaveBeenCalledTimes(2);
        expect(result).toEqual({ tombstoned: 3, deleted: 0, slices: 2, outcome: 'swept' });
    });

    // mirrors createIntegrationInboxBulkTask's own wall-clock-budget test — a resync-sized
    // backlog of superseded groups must not keep this task's execute() running forever.
    it('stops looping once the wall-clock budget is spent, even if still tombstoning rows', async () => {
        let now = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const purgeSupersededProcessedRows = vi.fn().mockImplementation(async () => {
            now += INBOX_RETENTION_WALL_CLOCK_BUDGET_MS;
            return { tombstoned: 5, finished: false, outcome: 'swept' };
        });
        const task = createIntegrationInboxRetentionTask(makeOptions('central'));

        const result = await task.options.execute({
            injector: {
                get: () => ({ purgeSupersededProcessedRows, deleteExpiredTombstones }),
            } as never,
            scheduledContext: {} as never,
            params: {},
        });

        expect(purgeSupersededProcessedRows).toHaveBeenCalledTimes(1);
        expect(result).toEqual({ tombstoned: 5, deleted: 0, slices: 1, outcome: 'swept' });
    });

    it('caps each slice statement timeout to the remaining budget and reports a timeout outcome', async () => {
        let now = 0;
        vi.spyOn(Date, 'now').mockImplementation(() => now);
        const purgeSupersededProcessedRows = vi.fn().mockImplementation(async () => {
            now += INBOX_RETENTION_WALL_CLOCK_BUDGET_MS - 5_000;
            return { tombstoned: 0, finished: false, outcome: 'swept' };
        });
        const task = createIntegrationInboxRetentionTask(makeOptions('central'));

        await task.options.execute({
            injector: {
                get: () => ({ purgeSupersededProcessedRows, deleteExpiredTombstones }),
            } as never,
            scheduledContext: {} as never,
            params: {},
        });

        expect(purgeSupersededProcessedRows).toHaveBeenNthCalledWith(
            1,
            INBOX_RETENTION_STATEMENT_TIMEOUT_MS,
        );
        expect(purgeSupersededProcessedRows).toHaveBeenNthCalledWith(2, 5_000);

        purgeSupersededProcessedRows
            .mockReset()
            .mockResolvedValue({ tombstoned: 0, finished: true, outcome: 'timeout' });
        const result = await task.options.execute({
            injector: {
                get: () => ({ purgeSupersededProcessedRows, deleteExpiredTombstones }),
            } as never,
            scheduledContext: {} as never,
            params: {},
        });
        expect(result).toEqual({ tombstoned: 0, deleted: 0, slices: 1, outcome: 'timeout' });
    });
});

describe('createIntegrationInboxContactTask', () => {
    it('claims only the contact streams, and is skipped on a branch', async () => {
        const processPendingBatch = vi
            .fn()
            .mockResolvedValue({ processed: 1, failed: 0, claimed: 1 });
        const injector = { get: () => ({ processPendingBatch }) } as never;
        const run = (type: 'central' | 'branch'): Promise<unknown> =>
            createIntegrationInboxContactTask(makeOptions(type)).options.execute({
                injector,
                scheduledContext: {} as never,
                params: {},
            });
        expect(await run('branch')).toEqual({ skipped: true });
        expect(processPendingBatch).not.toHaveBeenCalled();
        await run('central');
        expect(processPendingBatch.mock.calls[0][0]).toEqual([...INBOX_CONTACT_STREAMS]);
    });
});

describe('createIntegrationInboxSalesDocumentTask', () => {
    it('claims only the sales document streams, and is skipped on a branch', async () => {
        const processPendingBatch = vi
            .fn()
            .mockResolvedValue({ processed: 1, failed: 0, claimed: 1 });
        const injector = { get: () => ({ processPendingBatch }) } as never;
        const run = (type: 'central' | 'branch'): Promise<unknown> =>
            createIntegrationInboxSalesDocumentTask(makeOptions(type)).options.execute({
                injector,
                scheduledContext: {} as never,
                params: {},
            });
        expect(await run('branch')).toEqual({ skipped: true });
        expect(processPendingBatch).not.toHaveBeenCalled();
        await run('central');
        expect(processPendingBatch.mock.calls[0][0]).toEqual([...INBOX_SALES_DOCUMENT_STREAMS]);
    });
});
