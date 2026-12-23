import { describe, expect, it } from 'vitest';

import { buildRebateProgramBody } from '../../rebate-agreement/rebate-program-body';
import type { RebateProgramFacts } from '../../rebate-agreement/rebate-program-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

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
    assortment: null,
    growth: null,
    scopeUuid: '66666666-6666-4666-8666-666666666666',
    scopeVersion: 3,
    participantsCount: 0,
    ownTemplateName: null,
    conditions: null,
    initiatorErpId: 'staff-1',
    belowFloorAllowed: false,
    fundingOwnPercent: null,
    fundingSupplierPercent: null,
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://portal.example.com' };

describe('rebate program approval body', () => {
    it('names the template and the participant rules and links the program page', () => {
        const body = buildRebateProgramBody(facts, options);
        expect(body.documentUrl).toBe(
            `https://portal.example.com/commercial-terms/rebate-programs/${facts.programUuid}`,
        );
        expect(body.rebateProgram.template.name).toBe('Программа по обороту');
        expect(body.rebateProgram.participantScope).toEqual({
            id: facts.scopeUuid,
            version: 3,
            name: 'Участники программы № 2000000001',
            participantsCount: 0,
        });
        expect(body.rebateProgram.goalKind).toBe('threshold');
        expect(body.rebateProgram.facts).toEqual({
            concessionEstimate: 700_000,
            maxRatePercent: 4,
            periodDays: 365,
        });
    });

    it('sends the approver facts: number, flag, planned effect (null when unknown), shares', () => {
        const stop = buildRebateProgramBody(
            {
                ...facts,
                budgetPolicy: 'stop',
                limitProgram: 700_000,
                belowFloorAllowed: true,
                fundingOwnPercent: 25,
                fundingSupplierPercent: 75,
            },
            options,
        );
        expect(stop.rebateProgram.approverFacts).toEqual({
            programNumber: facts.number,
            belowFloorAllowed: true,
            plannedEffect: 700_000,
            fundingOwnPercent: 25,
            fundingSupplierPercent: 75,
        });
        expect(approvalBodyViolations(stop)).toEqual([]);
        const open = buildRebateProgramBody({ ...facts, budgetPolicy: 'forecast-only' }, options);
        expect(open.rebateProgram.approverFacts.plannedEffect).toBeNull();
        expect(approvalBodyViolations(open)).toEqual([]);
    });

    it('omits the link without a portal url and keeps the cost unknown without a stop budget', () => {
        const body = buildRebateProgramBody(
            { ...facts, budgetPolicy: 'forecast-only', templateKey: 'other' },
            { sourceId: 'mivend' },
        );
        expect(body).not.toHaveProperty('documentUrl');
        expect(body.rebateProgram.template.name).toBe('Шаблон ретробонуса');
        expect(body.rebateProgram.facts.concessionEstimate).toBeNull();
    });

    it.each(['stop', 'cut-proportionally', 'forecast-only'])(
        'keeps the published contract with the %s budget',
        budgetPolicy => {
            const body = buildRebateProgramBody(
                { ...facts, budgetPolicy, limitPerParticipant: 50_000, goalAmount: 200_000 },
                options,
            );
            expect(approvalBodyViolations(body)).toEqual([]);
        },
    );

    it.each([
        ['documentId is not a uuid', { programUuid: 'program-1' }, 'documentId'],
        ['period reversed', { periodTo: '2026-01-01' }, 'period'],
        [
            'thresholds not ascending',
            {
                scale: [
                    { threshold: 5, ratePercent: 2 },
                    { threshold: 5, ratePercent: 3 },
                ],
            },
            'ascending',
        ],
        ['unknown goal kind', { goalKind: 'growth' }, 'goalKind'],
    ])('reports a broken body: %s', (_name, change, expected) => {
        const body = buildRebateProgramBody({ ...facts, ...change }, options);
        expect(approvalBodyViolations(body).join(';')).toContain(expected);
    });

    it('rejects another maximum rate and a part of another kind', () => {
        const body = buildRebateProgramBody(facts, options);
        body.rebateProgram.facts.maxRatePercent = 3;
        expect(approvalBodyViolations(body).join(';')).toContain('maxRatePercent');
        const mixed = { ...buildRebateProgramBody(facts, options), rebateAgreement: null };
        expect(approvalBodyViolations(mixed)).not.toEqual([]);
    });
});

describe('an assortment program', () => {
    it('sends the items and the target and passes the contract', () => {
        const body = buildRebateProgramBody(
            {
                ...facts,
                metric: 'assortment',
                scale: [{ threshold: 0, ratePercent: 2 }],
                assortment: {
                    target: 1,
                    items: [{ kind: 'category', erpId: 'g-1', name: 'Group' }],
                },
            },
            options,
        );
        expect(body.rebateProgram).toMatchObject({
            assortmentItems: [{ kind: 'category', id: 'g-1', name: 'Group' }],
            assortmentTarget: 1,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends the growth rule of the program and passes the contract', () => {
        const body = buildRebateProgramBody(
            {
                ...facts,
                metric: 'growth',
                scale: [{ threshold: 10, ratePercent: 2 }],
                growth: { basePeriod: 'year-before', minimumBase: 500000 },
            },
            options,
        );
        expect(body.rebateProgram.growth).toMatchObject({ comparison: 'year-ago' });
        expect(body.rebateProgram.growth?.zeroBasePolicy).toContain('5000.00');
        expect(approvalBodyViolations(body)).toEqual([]);
    });
});
