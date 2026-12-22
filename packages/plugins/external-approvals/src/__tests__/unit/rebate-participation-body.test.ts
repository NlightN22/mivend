import { describe, expect, it } from 'vitest';

import { buildRebateParticipationBody } from '../../rebate-agreement/rebate-participation-body';
import type { RebateParticipationFacts } from '../../rebate-agreement/rebate-participation-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: RebateParticipationFacts = {
    participationUuid: '11111111-1111-4111-8111-111111111111',
    attempt: 2,
    programUuid: '22222222-2222-4222-8222-222222222222',
    programNumber: '2001',
    currency: 'RUB',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    partnerId: 7,
    partnerName: 'Partner A',
    rejoinDate: '2027-02-01',
    previousExitDate: '2027-01-15',
    comment: 'back again',
    goalCommitmentId: null,
    goalAmount: 500_000,
    limitPerParticipant: null,
    scale: [{ ratePercent: 2 }, { ratePercent: 4 }],
    initiatorErpId: 'erp-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://portal.example.com' };

describe('rebate.participation body', () => {
    it('is the attempt of the participation with its goal and unknown cost', () => {
        const body = buildRebateParticipationBody(facts, options);
        expect(body).toMatchObject({
            documentId: facts.participationUuid,
            documentVersion: 2,
            rebateParticipation: {
                goal: { value: 500_000, currency: 'RUB' },
                facts: { concessionEstimate: null, maxRatePercent: 4 },
            },
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('links the partner page next to the programme page (Work 7.0.0)', () => {
        const body = buildRebateParticipationBody(facts, options);
        expect(body.links).toEqual([
            { kind: 'partner', url: 'https://portal.example.com/partners/7' },
        ]);
        expect(body.documentUrl).toContain('/commercial-terms/rebate-programs/');
    });

    it('sends no exit date for a first joining', () => {
        const body = buildRebateParticipationBody({ ...facts, previousExitDate: null }, options);
        expect(body.rebateParticipation).not.toHaveProperty('previousExitDate');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('breaks the contract when the return precedes the exit or the goal is fractional', () => {
        const body = buildRebateParticipationBody(
            { ...facts, rejoinDate: '2027-01-01', goalAmount: 10.5 },
            options,
        );
        expect(approvalBodyViolations(body)).toEqual(
            expect.arrayContaining([
                'rebateParticipation.rejoinDate must not be before previousExitDate',
                'rebateParticipation.goal.value of money must be a whole number',
            ]),
        );
    });
});
