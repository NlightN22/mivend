import { describe, expect, it, vi } from 'vitest';

import {
    buildRebateAgreementBody,
    type RebateAgreementFacts,
} from '../../rebate-agreement/rebate-agreement-body';
import { ApprovalsClient } from '../../approvals.client';
import {
    approvalBodyViolations,
    CONTRACT_REJECTION,
} from '../../request-contract/request-contract';

const facts: RebateAgreementFacts = {
    agreementUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000012',
    version: 2,
    currency: 'RUB',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    partnerName: 'Partner 1',
    templateKey: 'rebate-turnover',
    templateName: 'Ретробонус за оборот',
    templateVersion: 1,
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [
        { threshold: 100_000, ratePercent: 2 },
        { threshold: 500_000, ratePercent: 4.5 },
        { threshold: 900_000, ratePercent: 3 },
    ],
    limitAmount: null,
    goalAmount: 1_000_000,
    goalCommitmentUuid: null,
    assortment: null,
    scopeSize: 12,
    brandIds: [],
    categoryIds: [],
    goods: null,
    counterpartyScope: null,
    recipient: { id: 'cp-1', name: 'Office' },
    commitmentTarget: null,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend' };

describe('growth agreement on the pinned request schema', () => {
    const growth = { ...facts, metric: 'growth', goalAmount: null };

    it('is refused by the contract check with a readable reason', () => {
        const violations = approvalBodyViolations(buildRebateAgreementBody(growth, options));
        expect(violations.length).toBeGreaterThan(0);
        expect(violations.join(' ')).toContain('metric');
    });

    it('fails closed before sending: a 400 answer, no HTTP call', async () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        const client = new ApprovalsClient({
            instanceType: 'central',
            baseUrl: 'https://approvals.example.com',
            apiKey: 'k',
        });
        const answer = await client.createApproval(buildRebateAgreementBody(growth, options), 'k1');
        vi.unstubAllGlobals();
        expect(answer.status).toBe(400);
        expect(JSON.stringify(answer.body)).toContain(CONTRACT_REJECTION);
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});
