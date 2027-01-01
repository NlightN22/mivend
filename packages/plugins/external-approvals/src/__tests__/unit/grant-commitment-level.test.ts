import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildGrantRequestBody, type GrantFacts } from '../../grant/grant-request-body';
import { signedCommitmentUrl } from '../../grant/signed-commitment-url';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
const facts: GrantFacts = {
    grantRequestUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    version: 1,
    number: '0010000012',
    ruleErpId: 'portal-6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    percent: 7,
    validTo: '2099-12-31',
    counterparties: [{ id: 1, erpId: 'cp-1', name: 'Customer 1' }],
    justification: 'Volume held steady',
    supersedesDiscountRuleId: null,
    initiatorErpId: 'staff-1',
    approverFacts: {
        concessionEstimate: null,
        brandIds: [],
        categoryIds: [],
        scopeSize: 1,
        commitmentLevel: 'own',
    },
};

// The fixtures name fixed validity dates; a fixed clock keeps them in the future whenever the suite runs.
beforeEach(() => {
    vi.setSystemTime(new Date('2026-06-01T12:00:00Z'));
});
afterAll(() => {
    vi.useRealTimers();
});

describe('the commitment level of a discount.grant', () => {
    it.each(['none', 'own'])('sends %s as a fact and no signed-paper link', level => {
        const body = buildGrantRequestBody(
            { ...facts, approverFacts: { ...facts.approverFacts!, commitmentLevel: level } },
            options,
        );
        expect(body.discountGrant.facts).toMatchObject({ commitmentLevel: level });
        expect(body.links).toBeUndefined();
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends customer-signed with the page of the signed document as a link', () => {
        const url = 'https://manager.example.com/contracts/9';
        const body = buildGrantRequestBody(
            {
                ...facts,
                signedCommitmentUrl: url,
                approverFacts: { ...facts.approverFacts!, commitmentLevel: 'customer-signed' },
            },
            options,
        );
        expect(body.discountGrant.facts).toMatchObject({ commitmentLevel: 'customer-signed' });
        expect(body.links).toEqual([{ kind: 'signed-commitment', url }]);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('is a contract violation to say customer-signed without the link', () => {
        const body = buildGrantRequestBody(
            {
                ...facts,
                approverFacts: { ...facts.approverFacts!, commitmentLevel: 'customer-signed' },
            },
            options,
        );
        expect(approvalBodyViolations(body).join(';')).toContain('signed-commitment');
    });

    it('leaves the fact out for a marketing activity and refuses an unknown level', () => {
        const marketing = buildGrantRequestBody(
            { ...facts, approverFacts: { ...facts.approverFacts!, commitmentLevel: null } },
            options,
        );
        expect(marketing.discountGrant.facts).not.toHaveProperty('commitmentLevel');
        const odd = buildGrantRequestBody(
            { ...facts, approverFacts: { ...facts.approverFacts!, commitmentLevel: 'gold' } },
            options,
        );
        expect(approvalBodyViolations(odd).join(';')).toContain('commitmentLevel');
    });
});

describe('signedCommitmentUrl', () => {
    const customerSigned = { payload: { commitmentLevel: 'customer-signed' } };
    const page = '/commercial-terms/special-terms/7';

    it('is the page of the special terms for the customer-signed level only', () => {
        const base = 'https://manager.example.com';
        expect(signedCommitmentUrl(base, page, customerSigned)).toBe(
            'https://manager.example.com/commercial-terms/special-terms/7',
        );
        expect(signedCommitmentUrl(base, page, { payload: { commitmentLevel: 'own' } })).toBe(
            undefined,
        );
        expect(signedCommitmentUrl(base, undefined, customerSigned)).toBe(undefined);
    });

    it('is left out when the portal address is not https', () => {
        expect(signedCommitmentUrl('http://manager.example.com', page, customerSigned)).toBe(
            undefined,
        );
    });
});
