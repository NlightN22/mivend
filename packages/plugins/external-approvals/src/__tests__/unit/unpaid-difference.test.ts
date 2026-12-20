import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { OrderPaymentGuardService } from '../../order-payment-guard.service';

const ctx = {} as RequestContext;

function guard(
    over: { order?: object; settled?: number; limit?: boolean } = {},
): OrderPaymentGuardService {
    const order = {
        id: 1,
        active: false,
        state: 'PaymentSettled',
        totalWithTax: 1000,
        customFields: {},
        ...over.order,
    };
    const connection = {
        getRepository: () => ({ findOne: async () => order }),
        rawConnection: {},
    };
    const service = new OrderPaymentGuardService(
        connection as never,
        {
            assess: async () => ({ limitControlled: over.limit ?? false }),
        } as never,
    );
    Object.assign(service, {
        settledTotal: async () => over.settled ?? 900,
        blocksSend: async () => !over.limit && (over.settled ?? 900) < order.totalWithTax,
    });
    return service;
}

describe('what a held paid order still lacks (#514)', () => {
    it('is the total less what was paid', async () => {
        expect(await guard().unpaidDifference(ctx, 1)).toBe(100);
    });

    it('is nothing once paid in full, never paid, on credit, in the ERP or cancelled', async () => {
        for (const over of [
            { settled: 1000 },
            { settled: 0 },
            { limit: true },
            { order: { customFields: { erpOrderId: 'e' } } },
            { order: { state: 'Cancelled' } },
            { order: { active: true } },
        ]) {
            expect(await guard(over).unpaidDifference(ctx, 1)).toBeNull();
        }
    });
});
