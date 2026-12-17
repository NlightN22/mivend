import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { ExternalOrderService } from '../../external-order.service';
import type { ExternalOrderInput } from '../../external-order.types';
import { testOrderStatusDictionary } from '../../testing/order-status-fixture';

const ctx = { channel: { defaultCurrencyCode: 'USD' } } as unknown as RequestContext;
const input = {
    erpOrderId: 'erp-1',
    counterpartyErpId: null,
    erpStatus: null,
    erpStatusAt: null,
    erpOrderStatus: '',
    documentNumber: null,
    contractId: null,
    orderDate: null,
    totalWithTaxMinor: 100,
    vatTotalMinor: null,
    amountIncludesVat: true,
    paidAmountMinor: null,
    lines: [],
    skippedLineCount: 0,
} satisfies ExternalOrderInput;

function setup(
    stored: string | null,
    reserveRows: unknown[],
): {
    update: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    record: ReturnType<typeof vi.fn>;
    apply: (i: ExternalOrderInput) => Promise<unknown>;
} {
    const update = vi.fn();
    const save = vi.fn().mockImplementation(async (o: { id?: number }) => ({ ...o, id: 5 }));
    const record = vi.fn();
    const service = new ExternalOrderService(
        {
            getRepository: () => ({ update, save, query: vi.fn().mockResolvedValue(reserveRows) }),
        } as never,
        { orderOptions: { orderCodeStrategy: { generate: async () => 'c' } } } as never,
        { findByErpId: vi.fn().mockResolvedValue(null) } as never,
        { record } as never,
        { dictionary: vi.fn().mockResolvedValue(testOrderStatusDictionary()) } as never,
    );
    const internals = service as unknown as Record<string, unknown>;
    internals.findByErpOrderId = vi.fn().mockResolvedValue(
        stored === null
            ? null
            : {
                  id: '1',
                  isExternal: true,
                  erpStatus: stored,
                  erpIsPosted: null,
                  erpStatusBeforeUnposted: null,
              },
    );
    internals.loadVariants = vi.fn().mockResolvedValue(new Map());
    internals.replaceLinesIfChanged = vi.fn();
    internals.insertLines = vi.fn();
    const run = (
        service as unknown as {
            apply: (c: RequestContext, i: ExternalOrderInput) => Promise<unknown>;
        }
    ).apply.bind(service);
    return { update, save, record, apply: i => run(ctx, i) };
}

describe('external order with no derivable status', () => {
    it('is created as no active reserve instead of the confirmed fallback', async () => {
        const { save, record, apply } = setup(null, []);
        await apply(input);
        expect(save.mock.calls[0][0].customFields.erpStatus).toBe('NO_ACTIVE_RESERVE');
        expect(save.mock.calls[0][0].state).toBe('PaymentAuthorized');
        expect(record.mock.calls[0][2]).toBe('NO_ACTIVE_RESERVE');
    });

    it('moves a stored confirmed fallback to no active reserve on refresh when nothing holds a reserve', async () => {
        const { update, record, apply } = setup('CONFIRMED', []);
        await apply(input);
        expect(update.mock.calls[0][1].customFields.erpStatus).toBe('NO_ACTIVE_RESERVE');
        expect(record.mock.calls[0][2]).toBe('NO_ACTIVE_RESERVE');
    });

    it('keeps the fallback while a live reserve or a deadline exists', async () => {
        const { update, apply } = setup('CONFIRMED', [{}]);
        await apply(input);
        expect(update.mock.calls[0][1].customFields.erpStatus).toBeUndefined();
    });

    it('moves on by the forward-only rule when the ERP derives a later status', async () => {
        const { update, apply } = setup('NO_ACTIVE_RESERVE', []);
        await apply({ ...input, erpStatus: 'PICKING' });
        expect(update.mock.calls[0][1].customFields.erpStatus).toBe('PICKING');
    });

    it('leaves a delivered order alone', async () => {
        const { update, apply } = setup('DELIVERED', []);
        await apply(input);
        expect(update.mock.calls[0][1].customFields.erpStatus).toBeUndefined();
    });
});
