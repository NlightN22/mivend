import { describe, expect, it } from 'vitest';

import { evaluateOrderOverpaid } from '../../order-overpaid.check';

describe('evaluateOrderOverpaid', () => {
    it('reports the overpaid amount when paid is above the total', () => {
        const [finding] = evaluateOrderOverpaid({ totalWithTax: 1000, paidAmountMinor: 1250 });
        expect(finding.messageKey).toBe('order.overpaid.paid-above-total');
        expect(finding.facts).toEqual({
            paidAmountMinor: 1250,
            totalWithTax: 1000,
            overpaidMinor: 250,
        });
    });

    it.each([
        ['paid equals the total', 1000],
        ['paid is below the total', 400],
        ['no paid amount reported', null],
    ])('raises nothing when %s', (_name, paid) => {
        expect(evaluateOrderOverpaid({ totalWithTax: 1000, paidAmountMinor: paid })).toEqual([]);
    });
});
