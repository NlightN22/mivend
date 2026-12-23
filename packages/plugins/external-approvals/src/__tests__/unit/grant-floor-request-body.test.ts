import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';

import createSchema from '../fixtures/create-approval.schema.json';
import floorSchema from '../fixtures/floor-approval.schema.json';
import { bodyOptions } from '../fixtures/credit-facts';
import { buildGrantFloorBody, floorDocumentKey } from '../../grant/grant-floor-request-body';
import type { GrantFloorFacts } from '../../grant/grant-floor-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const ajv = addFormats(new Ajv({ allErrors: true, strict: false }));
const validateCreate = ajv.compile(createSchema);
const validateFloor = ajv.compile(floorSchema);

const UUID = '3f2a9c1e-8b7d-4e55-9a10-7c6d5e4f3a21';
const facts = (over: Partial<GrantFloorFacts> = {}): GrantFloorFacts => ({
    grantRequestUuid: UUID,
    version: 1,
    number: '1042',
    initiatorErpId: 'manager-erp-1',
    currency: 'RUB',
    counterparty: { id: 77, erpId: 'counterparty-erp-1', name: 'Customer 123 LLC' },
    lines: [
        {
            productId: 'product-erp-1',
            productName: 'Product 1',
            referencePrice: 10_000,
            unitPrice: 9_300,
            floorPrice: 9_500,
            purchasePrice: 7_600,
            reason: 'below-floor',
        },
        {
            productId: 'product-erp-2',
            productName: 'Product 2',
            referencePrice: 10_000,
            unitPrice: 9_300,
            floorPrice: null,
            purchasePrice: null,
            reason: 'no-floor',
        },
    ],
    ...over,
});

describe('the floor approval body of a grant', () => {
    const body = buildGrantFloorBody(facts(), bodyOptions);

    it('keeps the contract of an order floor approval with a stable per counterparty document id', () => {
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: 'price.below-floor',
            documentId: `${UUID}:77`,
            documentVersion: 1,
            documentNumber: '1042',
            documentKind: 'discount-grant',
            initiator: { system: 'erp', id: 'manager-erp-1' },
            counterparty: { id: 'counterparty-erp-1', name: 'Customer 123 LLC' },
            currency: 'RUB',
            documentUrl: 'https://manager.example.com/discounts',
        });
        expect(validateCreate(body), JSON.stringify(validateCreate.errors)).toBe(true);
        expect(validateFloor(body), JSON.stringify(validateFloor.errors)).toBe(true);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('asks about one unit per position with exact decimals, the discount from the reference price', () => {
        expect(body.lines).toEqual([
            {
                productId: 'product-erp-1',
                productName: 'Product 1',
                quantity: 1,
                price: 93,
                discountPercent: 7,
                reason: 'below-floor',
                floorPrice: 95,
                purchasePrice: 76,
                floorBreakdown: { purchasePart: 9_500, maxRebateReserve: 0, rebateRefs: [] },
            },
            {
                productId: 'product-erp-2',
                productName: 'Product 2',
                quantity: 1,
                price: 93,
                discountPercent: 7,
                reason: 'no-floor',
            },
        ]);
    });

    it('never carries a credit or plan part, and no floor price on a floor-less line', () => {
        expect(body).not.toHaveProperty('credit');
        expect(body).not.toHaveProperty('salesPlan');
        expect(body.lines[1]).not.toHaveProperty('floorPrice');
    });
});

describe('the document kind', () => {
    it('is accepted for a floor approval and refused for any other type', () => {
        const body = buildGrantFloorBody(facts(), bodyOptions);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(approvalBodyViolations({ ...body, documentKind: 'invoice' }).length).toBeGreaterThan(
            0,
        );
        const credit = {
            source: 'mivend',
            approvalType: 'discount.grant',
            documentId: UUID,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'manager-erp-1' },
            documentKind: 'discount-grant',
            discountGrant: {
                number: '1',
                discountRuleId: 'r',
                percent: 5,
                validTo: '2099-01-01',
                counterparties: [{ id: 'c', name: 'C' }],
                justification: 'j',
            },
        };
        const plain: Partial<typeof credit> = { ...credit };
        delete plain.documentKind;
        expect(approvalBodyViolations(plain)).toEqual([]);
        expect(approvalBodyViolations(credit).join(' ')).toContain('not allowed for this type');
    });
});

describe('the document id', () => {
    it('is different for each counterparty, the same for each version, and short enough', () => {
        const a = floorDocumentKey(UUID, 1);
        const b = floorDocumentKey(UUID, 2);
        expect(a).not.toBe(b);
        expect(buildGrantFloorBody(facts({ version: 3 }), bodyOptions).documentId).toBe(
            floorDocumentKey(UUID, 77),
        );
        expect(floorDocumentKey(UUID, 2_147_483_647).length).toBeLessThanOrEqual(128);
    });

    it('links the page of the grant when its path is known', () => {
        const linked = buildGrantFloorBody(
            facts({ documentPath: '/commercial-terms/special-terms/15' }),
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(linked.documentUrl).toBe(
            'https://manager.example.com/commercial-terms/special-terms/15',
        );
    });
});
