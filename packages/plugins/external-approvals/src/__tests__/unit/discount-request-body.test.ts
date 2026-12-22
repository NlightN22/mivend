import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import { bodyOptions } from '../fixtures/credit-facts';
import { discountFacts } from '../fixtures/discount-facts';
import { chooseInitiator } from '../../discount-facts';
import { buildDiscountRequestBody, percentOf } from '../../discount-request-body';

describe('buildDiscountRequestBody', () => {
    const body = buildDiscountRequestBody(discountFacts, 2, bodyOptions);

    it('maps the facts to the agreed fields with decimal prices and the order uuid as document', () => {
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: 'discount.above-limit',
            documentId: discountFacts.orderUuid,
            documentVersion: 2,
            initiator: { system: 'erp', id: 'staff-erp-1' },
            counterparty: { id: 'counterparty-erp-1', name: 'Customer 123 LLC' },
            currency: 'RUB',
            documentUrl: 'https://manager.example.com/orders/ORD-300',
        });
    });

    it('derives the percent from the prices it sends, rounded to two decimals, lines ordered by id', () => {
        expect(body.discountLines).toEqual([
            {
                lineId: '3',
                productErpId: 'product-erp-1',
                referencePrice: 200,
                effectivePrice: 180,
                percent: 10,
            },
            {
                lineId: '12',
                productErpId: 'product-erp-2',
                referencePrice: 100,
                effectivePrice: 66.67,
                percent: 33.33,
            },
        ]);
        for (const l of body.discountLines) {
            expect(
                Math.abs(
                    ((l.referencePrice - l.effectivePrice) / l.referencePrice) * 100 - l.percent,
                ),
            ).toBeLessThanOrEqual(0.01);
            expect(l.effectivePrice).toBeLessThanOrEqual(l.referencePrice);
        }
        expect(new Set(body.discountLines.map(l => l.lineId)).size).toBe(body.discountLines.length);
    });

    it('omits the counterparty when none is known and is deterministic for the same facts', () => {
        const without = buildDiscountRequestBody(
            { ...discountFacts, counterparty: null },
            1,
            bodyOptions,
        );
        expect(without).not.toHaveProperty('counterparty');
        expect(buildDiscountRequestBody(discountFacts, 1, bodyOptions)).toEqual(
            buildDiscountRequestBody(discountFacts, 1, bodyOptions),
        );
    });

    it('rounds the percent half up to two decimals', () => {
        expect(percentOf(300, 200)).toBe(33.33);
        expect(percentOf(100, 99.99)).toBe(0.01);
    });
});

describe('chooseInitiator', () => {
    it('takes the single setter, else the assigned manager, else nobody', () => {
        expect(chooseInitiator([{ setterErpId: 'a' }, { setterErpId: 'a' }], 'm')).toBe('a');
        expect(chooseInitiator([{ setterErpId: 'a' }, { setterErpId: 'b' }], 'm')).toBe('m');
        expect(chooseInitiator([{ setterErpId: null }], 'm')).toBe('m');
        expect(chooseInitiator([{ setterErpId: null }], null)).toBeNull();
        expect(chooseInitiator([{ setterErpId: 'a' }, { setterErpId: null }], null)).toBeNull();
    });
});

describe('Work 7.0.0 links (discount.above-limit)', () => {
    it('names the counterparty and the document', () => {
        expectLinkKinds(buildDiscountRequestBody(discountFacts, 1, bodyOptions), [
            'counterparty',
            'document',
        ]);
    });
});
