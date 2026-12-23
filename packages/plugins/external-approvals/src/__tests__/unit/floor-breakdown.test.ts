import { describe, expect, it } from 'vitest';

import { appliedDiscountsOf, floorBreakdownOf, lineAppliedDiscounts } from '../../floor-breakdown';
import { buildFloorRequestBody } from '../../floor-request-body';
import { buildGrantFloorBody } from '../../grant/grant-floor-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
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

    it('splits the floor into the purchase part and the rebate reserve, and sends the agreements', () => {
        const refs = [
            { number: '7001', ratePercent: 10, uuid: 'u7001', kind: 'agreement' as const },
        ];
        expect(
            floorBreakdownOf(1_000, { reserve: 100, refs }, 'https://manager.example.com'),
        ).toEqual({
            purchasePart: 900,
            maxRebateReserve: 100,
            rebateRefs: [
                {
                    number: '7001',
                    ratePercent: 10,
                    url: 'https://manager.example.com/commercial-terms/rebate-agreements/u7001',
                },
            ],
        });
        expect(floorBreakdownOf(1_000, { reserve: 0, refs })).toEqual({
            purchasePart: 1_000,
            maxRebateReserve: 0,
            rebateRefs: [],
        });
        const body = buildFloorRequestBody(
            {
                ...floorFacts,
                lines: [{ ...line, floorPrice: 8_800, rebateReserve: 800, rebateRefs: refs }],
            },
            1,
            options,
        );
        expect(body.lines[0]).toMatchObject({
            floorPrice: 88,
            floorBreakdown: {
                purchasePart: 8_000,
                maxRebateReserve: 800,
                rebateRefs: [
                    {
                        number: '7001',
                        ratePercent: 10,
                        url: 'https://manager.example.com/commercial-terms/rebate-agreements/u7001',
                    },
                ],
            },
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

    it('carries the rebate reserve on a grant floor line', () => {
        const body = buildGrantFloorBody(
            {
                grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
                version: 1,
                number: '0010000012',
                initiatorErpId: 'staff-1',
                currency: 'RUB',
                counterparties: [{ id: 5, erpId: 'cp-1', name: 'Customer 1' }],
                lines: [
                    {
                        productId: 'p-1',
                        productName: 'A',
                        referencePrice: 10_000,
                        unitPrice: 8_000,
                        floorPrice: 8_800,
                        purchasePrice: 7_000,
                        rebateReserve: 800,
                        rebateRefs: [
                            {
                                number: '7001',
                                ratePercent: 9,
                                uuid: 'u7001',
                                kind: 'agreement' as const,
                            },
                        ],
                        reason: 'below-floor',
                    },
                ],
            },
            options,
        );
        expect(body.lines[0].floorBreakdown).toEqual({
            purchasePart: 8_000,
            maxRebateReserve: 800,
            rebateRefs: [
                {
                    number: '7001',
                    ratePercent: 9,
                    url: 'https://manager.example.com/commercial-terms/rebate-agreements/u7001',
                },
            ],
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends the breakdown on the below-floor lines of a grant and stays deterministic', () => {
        const facts = {
            grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
            version: 1,
            number: '0010000012',
            initiatorErpId: 'staff-1',
            currency: 'RUB',
            counterparties: [{ id: 5, erpId: 'cp-1', name: 'Customer 1' }],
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

describe('applied discounts of a line', () => {
    const setup = [{ kind: 'setup', percent: 12 }];

    it('agrees with the discount percent of a rule-discounted line', () => {
        const body = buildFloorRequestBody(
            {
                ...floorFacts,
                lines: [
                    {
                        ...line,
                        unitPrice: 1_112_681,
                        referencePrice: 1_264_410,
                        floorPrice: 1_200_000,
                        appliedDiscounts: lineAppliedDiscounts(null, setup),
                    },
                ],
            },
            1,
            options,
        );
        expect(body.lines[0].discountPercent).toBe(12);
        expect(body.lines[0].appliedDiscounts?.[0].percent).toBe(12);
    });

    it('names a manual price as manual, and nothing once it is back at the reference', () => {
        expect(lineAppliedDiscounts(5, setup)).toEqual([
            { kind: 'manual', percent: 5, number: null },
        ]);
        expect(lineAppliedDiscounts(0, setup)).toEqual([]);
    });
});
