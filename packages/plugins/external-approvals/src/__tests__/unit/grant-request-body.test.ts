import { describe, expect, it } from 'vitest';

import {
    GRANT_APPROVAL_TYPE,
    buildGrantRequestBody,
    type GrantFacts,
} from '../../grant/grant-request-body';

const facts: GrantFacts = {
    grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '0010000012',
    ruleErpId: 'portal-6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    percent: 7,
    validTo: '2026-12-31',
    counterparties: [
        { erpId: 'cp-1', name: 'Customer 1' },
        { erpId: 'cp-2', name: 'x'.repeat(300) },
    ],
    justification: 'Volume held steady',
    supersedesDiscountRuleId: null,
    initiatorErpId: 'staff-1',
};

describe('buildGrantRequestBody', () => {
    it('carries the agreed fields, a uuid document id, the rule percent and no currency', () => {
        const body = buildGrantRequestBody(facts, { sourceId: 'mivend' });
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
                validTo: '2026-12-31',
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
            { sourceId: 'mivend' },
        );
        expect(discountGrant.scope).toBe('all-customers');
        expect(discountGrant).not.toHaveProperty('counterparties');
    });

    it('sends no scope for a customer grant, so its body stays what it was', () => {
        const { discountGrant } = buildGrantRequestBody(facts, { sourceId: 'mivend' });
        expect(discountGrant).not.toHaveProperty('scope');
    });

    it('names the replaced rule only for a renewal', () => {
        const plain = buildGrantRequestBody(facts, { sourceId: 'mivend' });
        expect(plain.discountGrant).not.toHaveProperty('supersedesDiscountRuleId');
        const renewal = buildGrantRequestBody(
            { ...facts, supersedesDiscountRuleId: 'portal-old', version: 2 },
            { sourceId: 'mivend' },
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
});
