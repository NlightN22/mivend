import Ajv from 'ajv';
import { expectLinkKinds } from '../fixtures/link-kinds';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

import createSchema from '../fixtures/create-approval.schema.json';
import floorSchema from '../fixtures/floor-approval.schema.json';
import { bodyOptions } from '../fixtures/credit-facts';
import { floorFacts } from '../fixtures/floor-facts';
import { FLOOR_NO_PRODUCT_ID_CODE, planFloorRequest } from '../../floor-facts';
import { buildFloorRequestBody } from '../../floor-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
const validateCreate = ajv.compile(createSchema);
const validateFloor = ajv.compile(floorSchema);

describe('buildFloorRequestBody', () => {
    const body = buildFloorRequestBody(floorFacts, 2, bodyOptions);

    it('maps the facts to the agreed fields with exact decimals', () => {
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: 'price.below-floor',
            documentId: floorFacts.orderUuid,
            documentVersion: 2,
            initiator: { system: 'erp', id: 'manager-erp-1' },
            counterparty: { id: 'counterparty-erp-1', name: 'Customer 123 LLC' },
            currency: 'RUB',
            documentUrl: 'https://manager.example.com/orders/ORD-200',
        });
        expect(body.lines).toEqual([
            {
                productId: 'product-erp-1',
                productName: 'Product 1',
                quantity: 3,
                price: 99.99,
                discountPercent: 0,
                reason: 'below-floor',
                floorPrice: 100.01,
                purchasePrice: 80.05,
                floorBreakdown: { purchasePart: 10_001, maxRebateReserve: 0, rebateRefs: [] },
            },
            {
                productId: 'product-erp-2',
                productName: 'Product 2',
                quantity: 1,
                price: 0.29,
                discountPercent: 0,
                reason: 'below-floor',
                floorPrice: 0.3,
                floorBreakdown: { purchasePart: 30, maxRebateReserve: 0, rebateRefs: [] },
            },
        ]);
    });

    it('derives the line discount percent from the reference price, never negative', () => {
        const lines = [
            { ...floorFacts.lines[0], unitPrice: 9_000, referencePrice: 10_000 },
            { ...floorFacts.lines[1], unitPrice: 29, referencePrice: 20 },
        ];
        const built = buildFloorRequestBody({ ...floorFacts, lines }, 1, bodyOptions);
        expect(built.lines.map(l => l.discountPercent)).toEqual([10, 0]);
        expect(validateCreate(built)).toBe(true);
    });

    it('never carries a multiplier or a purchase responsible', () => {
        const text = JSON.stringify(body).toLowerCase();
        expect(text).not.toContain('multiplier');
        expect(body).not.toHaveProperty('participants');
    });

    it('validates against the create schema and the floor lines schema', () => {
        expect(validateCreate(body)).toBe(true);
        expect(validateFloor(body)).toBe(true);
    });

    it('leaves out a period netted negative by returns and the whole array when none is left', () => {
        const line = (
            purchases: Array<{ period: '30d' | '6m'; quantity: number; amountKopecks: number }>,
        ) => ({
            ...floorFacts,
            lines: [{ ...floorFacts.lines[0], purchases }],
        });
        const mixed = buildFloorRequestBody(
            line([
                { period: '30d', quantity: -1, amountKopecks: -153_046 },
                { period: '6m', quantity: 5, amountKopecks: 701_163 },
            ]),
            1,
            bodyOptions,
        );
        expect(mixed.lines[0].purchases).toEqual([{ period: '6m', quantity: 5, amount: 7011.63 }]);
        expect(approvalBodyViolations(mixed)).toEqual([]);
        const none = buildFloorRequestBody(
            line([{ period: '30d', quantity: -1, amountKopecks: -153_046 }]),
            1,
            bodyOptions,
        );
        expect(none.lines[0]).not.toHaveProperty('purchases');
    });

    it('the contract refuses a negative purchase amount or quantity before sending', () => {
        const bad = buildFloorRequestBody(floorFacts, 1, bodyOptions);
        bad.lines[0].purchases = [{ period: '30d', quantity: -1, amount: 1 }];
        expect(approvalBodyViolations(bad).length).toBeGreaterThan(0);
    });

    it('marks a floor-less line with its reason and no floorPrice', () => {
        const lines = [{ ...floorFacts.lines[0], floorPrice: null }];
        const built = buildFloorRequestBody({ ...floorFacts, lines }, 1, bodyOptions);
        expect(built.lines[0]).toMatchObject({ reason: 'no-floor' });
        expect(built.lines[0]).not.toHaveProperty('floorPrice');
        expect(validateFloor({ ...built })).toBe(true);
    });

    it('the floor schema refuses a floor-less line that carries a floor price', () => {
        const bad = { ...body, lines: [{ ...body.lines[0], reason: 'no-floor' }] };
        expect(validateFloor(bad)).toBe(false);
    });
});

describe('planFloorRequest', () => {
    const line = (
        status: 'ok' | 'below-floor' | 'no-floor',
        productId: string | null = 'p',
    ): { status: typeof status; productId: string | null } => ({
        status,
        productId,
    });

    it('needs nothing when every line is fine', () => {
        expect(planFloorRequest([line('ok')])).toEqual({ kind: 'none' });
        expect(planFloorRequest([])).toEqual({ kind: 'none' });
    });

    it('sends only the below-floor lines', () => {
        const plan = planFloorRequest([line('ok'), line('below-floor', 'q')]);
        expect(plan).toEqual({ kind: 'request', lines: [line('below-floor', 'q')] });
    });

    it('sends floor-less lines alone or together with below-floor ones in one request', () => {
        expect(planFloorRequest([line('no-floor')])).toEqual({
            kind: 'request',
            lines: [line('no-floor')],
        });
        expect(planFloorRequest([line('ok'), line('below-floor'), line('no-floor')])).toEqual({
            kind: 'request',
            lines: [line('below-floor'), line('no-floor')],
        });
    });

    it('holds an order whose below-floor product has no ERP id', () => {
        expect(planFloorRequest([line('below-floor', null)])).toEqual({
            kind: 'manager-decision',
            code: FLOOR_NO_PRODUCT_ID_CODE,
        });
    });
});

describe('Work 7.0.0 links (price.below-floor)', () => {
    it('names the counterparty and the document', () => {
        expectLinkKinds(buildFloorRequestBody(floorFacts, 1, bodyOptions), [
            'counterparty',
            'document',
        ]);
    });
});
