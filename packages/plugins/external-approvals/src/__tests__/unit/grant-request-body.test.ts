import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    GRANT_APPROVAL_TYPE,
    buildGrantRequestBody,
    type GrantFacts,
} from '../../grant/grant-request-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: GrantFacts = {
    grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '0010000012',
    ruleErpId: 'portal-6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    percent: 7,
    validTo: '2099-12-31',
    counterparties: [
        { id: 1, erpId: 'cp-1', name: 'Customer 1' },
        { id: 2, erpId: 'cp-2', name: 'x'.repeat(300) },
    ],
    justification: 'Volume held steady',
    supersedesDiscountRuleId: null,
    initiatorErpId: 'staff-1',
};

// The fixtures name fixed validity dates; a fixed clock keeps them in the future whenever the suite runs.
beforeEach(() => {
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
});
afterAll(() => {
    vi.useRealTimers();
});

describe('buildGrantRequestBody', () => {
    it('says what terms that set a price really give, before the justification', () => {
        const benefit = {
            type: 'fixed-price',
            priceTypeCode: 'price-type-wholesale',
            percent: 0,
            fixedPrice: 12_345,
            currencyCode: 'RUB',
            productNames: ['Product A'],
            productGroup: null,
        };
        const fixed = buildGrantRequestBody(
            { ...facts, benefit },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(fixed.discountGrant.justification).toMatch(
            /^ФИКСИРОВАННАЯ ЦЕНА 123\.45 RUB[\s\S]*Product A[\s\S]*price-type-wholesale[\s\S]*Volume held steady$/,
        );
        const final = buildGrantRequestBody(
            { ...facts, benefit: { ...benefit, type: 'final-discount', percent: 30 } },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(final.discountGrant.justification).toContain('FINAL discount 30%');
        const long = buildGrantRequestBody(
            { ...facts, justification: 'x'.repeat(5000), benefit },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(long.discountGrant.justification.length).toBeLessThanOrEqual(4000);
    });

    it('breaks the contract without an https link base, which a contour must set', () => {
        const plain = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'http://localhost:5194',
        });
        expect(approvalBodyViolations(plain).join()).toContain('url');
        const secure = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://localhost:5194',
        });
        expect(approvalBodyViolations(secure)).toEqual([]);
    });

    it('sends a gift and a bundle as an additional discount that names the products', () => {
        const base = {
            priceTypeCode: 'price-type-wholesale',
            productNames: [],
            productGroup: null,
        };
        const gift = buildGrantRequestBody(
            {
                ...facts,
                percent: 100,
                benefit: {
                    ...base,
                    type: 'gift',
                    percent: 100,
                    gift: {
                        triggerName: 'Product A',
                        triggerQuantity: 10,
                        giftName: 'Product B',
                        giftQuantity: 2,
                    },
                },
            },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        const bundle = buildGrantRequestBody(
            {
                ...facts,
                percent: 7,
                benefit: {
                    ...base,
                    type: 'bundle',
                    percent: 7,
                    bundle: {
                        percent: 7,
                        parts: [
                            { name: 'Product A', quantity: 2 },
                            { name: 'Product B', quantity: 3 },
                        ],
                    },
                },
            },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(gift.discountGrant.benefitKind).toBe('additional-discount');
        expect(gift.discountGrant.justification).toContain(
            'buy 10 x Product A, get 2 x Product B free',
        );
        expect(bundle.discountGrant.justification).toContain(
            'Product A x 2 + Product B x 3 together, 7% off',
        );
        expect(approvalBodyViolations(gift)).toEqual([]);
        expect(approvalBodyViolations(bundle)).toEqual([]);
    });

    it('sends the kind of benefit, the price of a fixed price and the consequence', () => {
        const benefit = {
            type: 'fixed-price',
            priceTypeCode: 'price-type-wholesale',
            percent: 0,
            fixedPrice: 12_345,
            currencyCode: 'RUB',
            productNames: ['Product A'],
            productGroup: null,
        };
        const body = buildGrantRequestBody(
            { ...facts, percent: -3, benefit, commitmentMissAction: 'target_only' },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(body.discountGrant).toMatchObject({
            percent: -3,
            benefitKind: 'fixed-price',
            fixedPrice: { amount: 12_345, currency: 'RUB' },
            unmetConsequence: 'no-sanction',
        });
        expect(body.discountGrant.justification).toContain('above price list');
        expect(approvalBodyViolations(body)).toEqual([]);
        const plain = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        }).discountGrant;
        expect(plain.benefitKind).toBe('additional-discount');
        expect(plain).not.toHaveProperty('fixedPrice');
        expect(plain).not.toHaveProperty('unmetConsequence');
    });

    it('carries the agreed fields, a uuid document id, the rule percent and no currency', () => {
        const body = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: GRANT_APPROVAL_TYPE,
            documentId: facts.grantRequestUuid,
            documentVersion: 1,
            initiator: { system: 'erp', id: 'staff-1' },
            discountGrant: {
                number: '0010000012',
                discountRuleId: facts.ruleErpId,
                percent: 7,
                validTo: '2099-12-31',
                justification: 'Volume held steady',
            },
        });
        expect(body.documentId).toMatch(/^[0-9a-f-]{36}$/);
        expect(body.discountGrant.number).toMatch(/^[0-9]{1,32}$/);
        expect(body).not.toHaveProperty('currency');
    });

    it('snapshots every counterparty once with a clipped name', () => {
        const { counterparties } = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
        }).discountGrant;
        expect((counterparties ?? []).map(c => c.id)).toEqual(['cp-1', 'cp-2']);
        expect(counterparties?.[1].name).toHaveLength(200);
    });

    it('marks a grant without counterparties as scope all-customers and sends no list', () => {
        const { discountGrant } = buildGrantRequestBody(
            { ...facts, counterparties: [] },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(discountGrant.scope).toBe('all-customers');
        expect(discountGrant).not.toHaveProperty('counterparties');
    });

    it('sends no scope for a customer grant, so its body stays what it was', () => {
        const { discountGrant } = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(discountGrant).not.toHaveProperty('scope');
    });

    it('names the replaced rule only for a renewal', () => {
        const plain = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(plain.discountGrant).not.toHaveProperty('supersedesDiscountRuleId');
        const renewal = buildGrantRequestBody(
            { ...facts, supersedesDiscountRuleId: 'portal-old', version: 2 },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(renewal.discountGrant.supersedesDiscountRuleId).toBe('portal-old');
        expect(renewal.documentVersion).toBe(2);
    });

    it('sends a document link only for an https base', () => {
        const https = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(https.documentUrl).toBe('https://manager.example.com/discounts');
        const http = buildGrantRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'http://manager.example.com',
        });
        expect(http).not.toHaveProperty('documentUrl');
    });

    it('links the page of this grant when its path is known', () => {
        const body = buildGrantRequestBody(
            { ...facts, documentPath: '/commercial-terms/special-terms/15' },
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(body.documentUrl).toBe(
            'https://manager.example.com/commercial-terms/special-terms/15',
        );
    });
});

describe('Work 7.0.0 links (discount.grant)', () => {
    it('names the document for a grant to customers and for a company-wide one', () => {
        const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
        expectLinkKinds(buildGrantRequestBody(facts, options), ['document']);
        expectLinkKinds(buildGrantRequestBody({ ...facts, counterparties: [] }, options), [
            'document',
        ]);
    });

    it('tells the approver who pays at the start of the justification, and only when stated', () => {
        const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
        const funded = buildGrantRequestBody(
            { ...facts, fundingOwnPercent: 40, fundingSupplierPercent: 60 },
            options,
        );
        expect(funded.discountGrant.justification.startsWith('ФИНАНСИРОВАНИЕ: ')).toBe(true);
        expect(funded.discountGrant.justification).toContain('FUNDING: own 40%, supplier 60%');
        expect(funded.discountGrant.justification.endsWith('Volume held steady')).toBe(true);
        expect(approvalBodyViolations(funded)).toEqual([]);
        const one = buildGrantRequestBody({ ...facts, fundingSupplierPercent: 25 }, options);
        expect(one.discountGrant.justification).toContain('FUNDING: supplier 25%');
        expect(buildGrantRequestBody(facts, options).discountGrant.justification).toBe(
            'Volume held steady',
        );
    });
});
