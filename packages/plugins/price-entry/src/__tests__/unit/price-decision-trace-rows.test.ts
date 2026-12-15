import { describe, expect, it } from 'vitest';

import type { OrderLineTrace } from '../../order-discount.service';
import { decisionHash, manualRow, pricedRow } from '../../price-decision-trace-rows';

const order = { id: 1, customFields: { uuid: '11111111-1111-4111-8111-111111111111' } };
const line = {
    id: 7,
    quantity: 3,
    listPriceIncludesTax: false,
    proratedUnitPrice: 900,
    customFields: {},
};
const trace: OrderLineTrace = {
    priceTypeCode: 'price-type-wholesale',
    basePrice: 1000,
    percent: 10,
    customerPrice: 900,
    orderDiscountShare: 300,
    winner: null,
    candidates: [],
    truncated: false,
};

describe('decision trace rows', () => {
    it('carries the order-level discount share of a priced line', () => {
        const row = pricedRow(order as never, line as never, trace);
        expect(row).toMatchObject({ unitAmount: 100, orderDiscountShare: 300 });
    });

    it('a manual row has no order-level share', () => {
        const row = manualRow(
            order as never,
            line as never,
            {
                reference: 1000,
                effective: 900,
                percent: 10,
            } as never,
        );
        expect(row.orderDiscountShare).toBe(0);
    });

    it('the decision hash does not change with the order-level share', () => {
        const base = pricedRow(order as never, line as never, trace);
        const other = pricedRow(order as never, line as never, {
            ...trace,
            orderDiscountShare: 999,
        });
        const o = { customerId: 5, customFields: {} } as never;
        expect(decisionHash(o, [base])).toBe(decisionHash(o, [other]));
    });
});
