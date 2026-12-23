import { describe, expect, it } from 'vitest';

import {
    buildRebateAgreementBody,
    type RebateAgreementFacts,
} from '../../rebate-agreement/rebate-agreement-body';
import { buildRebateSettlementBody } from '../../rebate-agreement/rebate-settlement-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: RebateAgreementFacts = {
    agreementUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    number: '1000000012',
    version: 2,
    currency: 'RUB',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    partnerId: 7,
    partnerName: 'Partner 1',
    templateKey: 'rebate-turnover',
    templateName: 'Ретробонус за оборот',
    templateVersion: 1,
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    metric: 'turnover',
    scaleMethod: 'whole-turnover',
    scale: [
        { threshold: 100_000, ratePercent: 2 },
        { threshold: 500_000, ratePercent: 4.5 },
        { threshold: 900_000, ratePercent: 3 },
    ],
    limitAmount: null,
    goalAmount: 1_000_000,
    goalPartnerCommitmentUuid: null,
    goalSnapshotAmount: null,
    assortment: null,
    growth: null,
    scopeSize: 12,
    brandIds: [],
    categoryIds: [],
    goods: null,
    counterpartyScope: null,
    recipient: { id: 'cp-1', name: 'Office' },
    commitmentTarget: null,
    belowFloorAllowed: false,
    hasCommitments: false,
    fundingOwnPercent: null,
    fundingSupplierPercent: null,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend' };

const growth: RebateAgreementFacts = {
    ...facts,
    templateKey: 'rebate-growth',
    metric: 'growth',
    goalAmount: null,
    limitAmount: 5_000_000,
    scale: [
        { threshold: 5, ratePercent: 1 },
        { threshold: 15, ratePercent: 2.5 },
    ],
    growth: { basePeriod: 'year-before', minimumBase: 200_000 },
};
const growthOf = (body: ReturnType<typeof buildRebateAgreementBody>): Record<string, unknown> =>
    body.rebateAgreement.growth as unknown as Record<string, unknown>;
const mutated = (change: (rebate: Record<string, unknown>) => void): string[] => {
    const body = JSON.parse(JSON.stringify(buildRebateAgreementBody(growth, options)));
    change(body.rebateAgreement);
    return approvalBodyViolations(body);
};
const asGrowth = (rebate: Record<string, unknown>): Record<string, unknown> =>
    rebate.growth as Record<string, unknown>;

describe('growth agreement body on the pinned request schema', () => {
    it('maps the terms to a base period, a ladder and per-interval judging, and is accepted', () => {
        const body = buildRebateAgreementBody(growth, options);
        expect(body.rebateAgreement.metric).toBe('growth');
        expect(growthOf(body)).toMatchObject({
            basePeriod: 'year-before',
            baseFixedAfterPeriod: true,
            minimumBase: 200_000,
            stepsPercent: [
                { growthPercent: 5, ratePercent: 1 },
                { growthPercent: 15, ratePercent: 2.5 },
            ],
            judgedPerInterval: true,
        });
        expect(growthOf(body)).not.toHaveProperty('base');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends an unknown concession estimate and planned effect, never zero, and the ladder rate as maximum', () => {
        const { rebateAgreement } = buildRebateAgreementBody(growth, options);
        expect(rebateAgreement.facts.concessionEstimate).toBeNull();
        expect(rebateAgreement.approverFacts.plannedEffect).toBeNull();
        expect(rebateAgreement.facts.maxRatePercent).toBe(2.5);
    });

    it('omits the minimum base when there is none', () => {
        const body = buildRebateAgreementBody(
            { ...growth, growth: { basePeriod: 'previous', minimumBase: null } },
            options,
        );
        expect(growthOf(body)).not.toHaveProperty('minimumBase');
        expect(growthOf(body).basePeriod).toBe('previous');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('ignores growth terms on a metric that is not growth', () => {
        const body = buildRebateAgreementBody({ ...facts, growth: growth.growth }, options);
        expect(body.rebateAgreement).not.toHaveProperty('growth');
    });

    it('refuses growth beside another metric', () => {
        expect(mutated(r => (r.metric = 'turnover')).join(' ')).toContain(
            'needs the metric growth',
        );
    });

    it('refuses both or neither of base and basePeriod', () => {
        const base = {
            amount: 1,
            period: { from: '2026-01-01', to: '2026-12-31' },
            comparison: 'year-ago',
        };
        expect(mutated(r => (asGrowth(r).base = base)).join(' ')).toContain(
            'exactly one of base and basePeriod',
        );
        expect(mutated(r => (asGrowth(r).basePeriod = null)).join(' ')).toContain(
            'exactly one of base and basePeriod',
        );
    });

    it('refuses a fixed-after flag or a minimum base with an explicit base', () => {
        const base = {
            amount: 1,
            period: { from: '2026-01-01', to: '2026-12-31' },
            comparison: 'year-ago',
        };
        const problems = mutated(r => {
            asGrowth(r).basePeriod = null;
            asGrowth(r).base = base;
        });
        expect(problems.join(' ')).toContain('need basePeriod, not base');
    });

    it('refuses judging per interval set to false', () => {
        expect(mutated(r => (asGrowth(r).judgedPerInterval = false)).join(' ')).toContain(
            'true or absent',
        );
    });

    it('needs a target or a ladder', () => {
        expect(mutated(r => (asGrowth(r).stepsPercent = null)).join(' ')).toContain(
            'needs a target or stepsPercent',
        );
        expect(mutated(r => (asGrowth(r).target = { percent: 10 })).join(' ')).not.toContain(
            'target or',
        );
    });

    it('refuses a target with both or neither of percent and increment', () => {
        expect(
            mutated(r => (asGrowth(r).target = { percent: 1, increment: 2 })).join(' '),
        ).toContain('percent or an increment');
        expect(mutated(r => (asGrowth(r).target = {})).join(' ')).toContain(
            'percent or an increment',
        );
    });

    it('refuses a ladder that does not ascend, is empty, too long or out of range', () => {
        const step = (growthPercent: number): Record<string, number> => ({
            growthPercent,
            ratePercent: 1,
        });
        const steps = (items: unknown[]) => (r: Record<string, unknown>) =>
            void (asGrowth(r).stepsPercent = items);
        expect(mutated(steps([step(5), step(5)])).join(' ')).toContain('strictly ascending');
        expect(mutated(steps([step(9), step(3)])).join(' ')).toContain('strictly ascending');
        expect(mutated(steps([])).length).toBeGreaterThan(0);
        expect(
            mutated(steps(Array.from({ length: 21 }, (_, i) => step(i + 1)))).length,
        ).toBeGreaterThan(0);
        expect(mutated(steps([step(0)])).length).toBeGreaterThan(0);
        expect(mutated(steps([step(100_001)])).length).toBeGreaterThan(0);
        expect(mutated(steps([step(1.5)])).length).toBeGreaterThan(0);
    });

    it('accepts a ladder of the largest allowed size and growth percent', () => {
        const step = (growthPercent: number): Record<string, number> => ({
            growthPercent,
            ratePercent: 1,
        });
        const ladder = Array.from({ length: 19 }, (_, i) => step(i + 1));
        const problems = mutated(r => {
            asGrowth(r).stepsPercent = [...ladder, step(100_000)];
        });
        expect(problems).toEqual([]);
    });

    it('requires the maximum rate to cover the scale and the ladder', () => {
        const problems = mutated(r => {
            asGrowth(r).stepsPercent = [{ growthPercent: 5, ratePercent: 9 }];
        });
        expect(problems.join(' ')).toContain('highest rate of the scale and the ladder');
    });

    it('requires an unknown concession estimate when the base is fixed after the period', () => {
        const problems = mutated(
            r => ((r.facts as Record<string, unknown>).concessionEstimate = 1000),
        );
        expect(problems.join(' ')).toContain('concessionEstimate must be null');
    });
});

describe('growth settlement base figure', () => {
    const settlement = {
        settlementUuid: '88888888-8888-4888-8888-888888888888',
        number: '3000000001',
        revision: 1,
        currency: 'RUB',
        partnerUuid: '33333333-3333-4333-8333-333333333333',
        partnerId: 7,
        partnerName: 'Partner 1',
        recipient: null,
        basisKind: 'agreement' as const,
        basisUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
        basisNumber: '1000000012',
        templateKey: 'rebate-growth',
        ownTemplateName: null,
        periodFrom: '2027-01-01',
        periodTo: '2027-03-31',
        turnover: 1_200_000,
        ratePercent: 2.5,
        calculatedAmount: 30_000,
        adjustmentAmount: 0,
        adjustmentReasons: [],
        assortment: null,
        baseFigure: null,
        initiatorErpId: 'staff-1',
    };

    it('sends the effective base with a human source phrase and the data date', () => {
        const body = buildRebateSettlementBody(
            {
                ...settlement,
                baseFigure: {
                    effective: 1_000_000,
                    basePeriod: 'previous',
                    dataDate: '2027-04-02T03:04:05.000Z',
                },
            },
            options,
        );
        expect(body.rebateSettlement.baseFigure).toEqual({
            amount: 1_000_000,
            source: 'Оборот предыдущего периода по статистике продаж',
            dataDate: '2027-04-02',
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends nothing without a base figure and refuses a key as the source', () => {
        const body = buildRebateSettlementBody(settlement, options);
        expect(body.rebateSettlement).not.toHaveProperty('baseFigure');
        const broken = JSON.parse(JSON.stringify(body));
        broken.rebateSettlement.baseFigure = { amount: 1, source: '', dataDate: '2027-04-02' };
        expect(approvalBodyViolations(broken).length).toBeGreaterThan(0);
        broken.rebateSettlement.baseFigure = { amount: 1, source: 'x', dataDate: '2027-04' };
        expect(approvalBodyViolations(broken).length).toBeGreaterThan(0);
    });
});
