import { describe, expect, it } from 'vitest';

import { buildRebateProgramBody } from '../../rebate-agreement/rebate-program-body';
import type { RebateProgramFacts } from '../../rebate-agreement/rebate-program-body';

const facts: RebateProgramFacts = {
    programUuid: '55555555-5555-4555-8555-555555555555',
    number: '2000000001',
    version: 2,
    currency: 'RUB',
    templateKey: 'rebate-program-turnover',
    templateVersion: 1,
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scale: [
        { threshold: 100_000, ratePercent: 2 },
        { threshold: 500_000, ratePercent: 4 },
    ],
    limitPerParticipant: null,
    limitProgram: 700_000,
    goalKind: 'threshold',
    goalAmount: null,
    budgetPolicy: 'stop',
    scopeUuid: '66666666-6666-4666-8666-666666666666',
    scopeVersion: 3,
    participantsCount: 0,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://portal.example.com' };

describe('rebate program approval body', () => {
    it('names the template and the participant rules and links the program page', () => {
        const body = buildRebateProgramBody(facts, options);
        expect(body.documentUrl).toBe(
            `https://portal.example.com/commercial-terms/rebate-programs/${facts.programUuid}`,
        );
        expect(body.rebateProgram.template.name).toBe('Turnover program');
        expect(body.rebateProgram.participantScope).toEqual({
            id: facts.scopeUuid,
            version: 3,
            name: 'Program 2000000001',
            participantsCount: 0,
        });
        expect(body.rebateProgram.goalKind).toBe('threshold');
        expect(body.rebateProgram.facts).toEqual({
            concessionEstimate: 700_000,
            maxRatePercent: 4,
            periodDays: 365,
        });
    });

    it('omits the link without a portal url and keeps the cost unknown without a stop budget', () => {
        const body = buildRebateProgramBody(
            { ...facts, budgetPolicy: 'forecast-only', templateKey: 'other' },
            { sourceId: 'mivend' },
        );
        expect(body).not.toHaveProperty('documentUrl');
        expect(body.rebateProgram.template.name).toBe('other');
        expect(body.rebateProgram.facts.concessionEstimate).toBeNull();
    });
});
