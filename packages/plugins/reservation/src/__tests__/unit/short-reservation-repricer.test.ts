import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { ShortReservationRepricer } from '../../short-reservation-repricer';

const ctx = {} as RequestContext;

function setup(
    over: { customFields?: object; submission?: string; payments?: object[]; after?: number } = {},
) {
    const order = {
        id: 1,
        code: 'ORD-1',
        totalWithTax: 900,
        customFields: over.customFields ?? {},
    };
    const orders = {
        findOne: vi.fn(async () => order),
        applyPriceAdjustments: vi.fn(async () => ({ totalWithTax: over.after ?? 1000 })),
    };
    const history = { createHistoryEntryForOrder: vi.fn(async () => undefined) };
    const eventBus = { publish: vi.fn(async () => undefined) };
    const orderChecks = { run: vi.fn(async () => undefined) };
    const repricer = new ShortReservationRepricer(
        { getRepository: () => ({ find: async () => over.payments ?? [] }) } as never,
        orders as never,
        history as never,
        eventBus as never,
        { get: () => ({ submissionState: async () => over.submission ?? 'none' }) } as never,
        orderChecks as never,
    );
    return { repricer, orders, history, eventBus, orderChecks };
}

describe('ShortReservationRepricer (#514)', () => {
    it('re-runs the discounts without repricing units, and tells the client of a new total', async () => {
        const { repricer, orders, history, eventBus } = setup();
        await repricer.reprice(ctx, 1);
        expect(orders.applyPriceAdjustments).toHaveBeenCalledWith(
            ctx,
            expect.anything(),
            [],
            undefined,
            { recalculateShipping: false },
        );
        expect(history.createHistoryEntryForOrder).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'ORDER_REPRICED',
                data: {
                    reason: 'reservation-shortage',
                    previousTotalWithTax: 900,
                    totalWithTax: 1000,
                },
            }),
            true,
        );
        expect(eventBus.publish).toHaveBeenCalledWith(
            expect.objectContaining({ previousTotalWithTax: 900, totalWithTax: 1000 }),
        );
    });

    it('rechecks the order only when it became dearer, and runs the hooks either way', async () => {
        for (const [after, checked] of [
            [1000, 1],
            [800, 0],
            [900, 0],
        ]) {
            const { repricer, orderChecks } = setup({ after });
            const hook = vi.fn(async () => undefined);
            repricer.onRepriced(hook);
            await repricer.reprice(ctx, 1);
            expect(orderChecks.run).toHaveBeenCalledTimes(checked);
            expect(hook).toHaveBeenCalledWith(ctx, '1');
        }
    });

    it('says nothing when the total does not change', async () => {
        const { repricer, history, eventBus } = setup({ after: 900 });
        await repricer.reprice(ctx, 1);
        expect(history.createHistoryEntryForOrder).not.toHaveBeenCalled();
        expect(eventBus.publish).not.toHaveBeenCalled();
    });

    it.each([
        ['an ERP order', { customFields: { isExternal: true } }],
        ['an order registered in the ERP', { customFields: { erpOrderId: 'e-1' } }],
        ['an order waiting to be sent', { submission: 'pending' }],
        ['an order already sent', { submission: 'sent' }],
        ['a paid order', { payments: [{ state: 'Settled' }] }],
    ])('leaves %s as it is', async (_name, over) => {
        const { repricer, orders } = setup(over);
        await repricer.reprice(ctx, 1);
        expect(orders.applyPriceAdjustments).not.toHaveBeenCalled();
    });
});
