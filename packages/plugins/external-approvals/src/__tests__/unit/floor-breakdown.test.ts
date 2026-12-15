import { describe, expect, it } from 'vitest';

import { appliedDiscountsOf, floorBreakdownOf } from '../../floor-breakdown';
import { buildFloorRequestBody } from '../../floor-request-body';
import { buildGrantFloorBody } from '../../grant/grant-floor-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const options = { sourceId: 'mivend' };
const floorFacts = {
    orderUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    orderCode: '100200',
    currency: 'RUB',
    counterpartyId: 5,
    counterpartyErpId: 'cp-1',
    counterpartyName: 'Customer 1',
    managerErpId: 'staff-1',
};
const line = {
    productId: 'p-1',
    productName: 'Product A',
    quantity: 2,
    unitPrice: 9_000,
    referencePrice: 10_000,
    purchasePrice: 8_000,
};

describe('floor breakdown and applied discounts', () => {
    it('keeps the floor price in currency units and the breakdown in minor units', () => {
        const body = buildFloorRequestBody(
            {
                ...floorFacts,
                lines: [
                    {
                        ...line,
                        floorPrice: 8_800,
                        appliedDiscounts: appliedDiscountsOf([{ kind: 'setup', percent: 10 }]),
                    },
                ],
            },
            1,
            options,
        );
        expect(body.lines[0]).toMatchObject({
            floorPrice: 88,
            purchasePrice: 80,
            floorBreakdown: { purchasePart: 8_800, maxRebateReserve: 0, rebateRefs: [] },
            appliedDiscounts: [{ kind: 'special-terms', percent: 10, number: null }],
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('omits the breakdown for a line without a floor and the discounts when none applied', () => {
        const body = buildFloorRequestBody(
            { ...floorFacts, lines: [{ ...line, floorPrice: null, appliedDiscounts: [] }] },
            1,
            options,
        );
        expect(body.lines[0]).not.toHaveProperty('floorBreakdown');
        expect(body.lines[0]).not.toHaveProperty('appliedDiscounts');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('maps rule kinds to stable codes and drops markups, list prices and unknown kinds', () => {
        expect(
            appliedDiscountsOf([
                { kind: 'promo', percent: 5 },
                { kind: 'ladder', percent: 3 },
                { kind: 'none', percent: null },
                { kind: 'grant', percent: -2 },
                { kind: 'other', percent: 4 },
            ]),
        ).toEqual([
            { kind: 'promo', percent: 5, number: null },
            { kind: 'ladder', percent: 3, number: null },
        ]);
        expect(floorBreakdownOf(100).purchasePart).toBe(100);
    });

    it('sends the breakdown on the below-floor lines of a grant and stays deterministic', () => {
        const facts = {
            grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
            version: 1,
            number: '0010000012',
            initiatorErpId: 'staff-1',
            currency: 'RUB',
            counterparty: { id: 5, erpId: 'cp-1', name: 'Customer 1' },
            lines: [
                {
                    productId: 'p-1',
                    productName: 'A',
                    referencePrice: 10_000,
                    unitPrice: 8_000,
                    floorPrice: 8_800,
                    purchasePrice: 8_000,
                    reason: 'below-floor' as const,
                },
                {
                    productId: 'p-2',
                    productName: 'B',
                    referencePrice: 10_000,
                    unitPrice: 8_000,
                    floorPrice: null,
                    purchasePrice: null,
                    reason: 'no-floor' as const,
                },
            ],
        };
        const body = buildGrantFloorBody(facts, options);
        expect(body.lines[0].floorBreakdown).toEqual({
            purchasePart: 8_800,
            maxRebateReserve: 0,
            rebateRefs: [],
        });
        expect(body.lines[1]).not.toHaveProperty('floorBreakdown');
        expect(buildGrantFloorBody(facts, options)).toEqual(body);
        expect(approvalBodyViolations(body)).toEqual([]);
    });
});
