import { describe, expect, it } from 'vitest';

import {
    buildRebateAgreementBody,
    concessionEstimate,
    periodDays,
    type RebateAgreementFacts,
} from '../../rebate-agreement/rebate-agreement-body';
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

const FLAT = [{ threshold: 0, ratePercent: 4.5 }];

describe('buildRebateAgreementBody', () => {
    it('matches the agreed shape and the contract schema', () => {
        const body = buildRebateAgreementBody(facts, options);
        expect(body).toMatchObject({
            approvalType: 'rebate.agreement',
            documentId: facts.agreementUuid,
            documentNumber: '1000000012',
            documentVersion: 2,
            initiator: { system: 'erp', id: 'staff-1' },
            currency: 'RUB',
            rebateAgreement: {
                partner: { id: facts.partnerUuid, name: 'Partner 1' },
                template: { key: 'rebate-turnover', name: 'Ретробонус за оборот', version: 1 },
                period: { from: '2027-01-01', to: '2027-12-31' },
                scopeSize: 12,
                facts: { periodDays: 365, brandIds: [], categoryIds: [] },
            },
        });
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('names the brands and categories of the goods conditions within the contract bounds', () => {
        const brandIds = Array.from({ length: 501 }, (_, i) => `m${i}`);
        const body = buildRebateAgreementBody({ ...facts, brandIds, categoryIds: ['c1'] }, options);
        expect(body.rebateAgreement.facts.brandIds).toHaveLength(500);
        expect(body.rebateAgreement.facts.categoryIds).toEqual(['c1']);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends the conditions in words with the commitment target, within the contract', () => {
        const body = buildRebateAgreementBody(
            {
                ...facts,
                goalAmount: null,
                goalPartnerCommitmentUuid: '77777777-7777-4777-8777-777777777777',
                goalSnapshotAmount: 1_250,
                commitmentTarget: { value: 1_250, currency: 'RUB' },
                counterpartyScope: { id: 'scope-1', version: 2, count: 3 },
                goods: {
                    include: [{ brands: [{ id: 'm1', name: 'Марка' }] }],
                    exclude: [{ products: [{ id: 'p1', name: 'Болт' }], productsTotal: 1 }],
                },
            },
            options,
        );
        expect(body.rebateAgreement.counterpartyScope?.name).toBe(
            `Контрагенты соглашения № ${facts.number}`,
        );
        expect(approvalBodyViolations(body)).toEqual([]);
        body.rebateAgreement.goalCommitmentTarget = { value: 1.5, currency: 'RUB' };
        body.rebateAgreement.productConditions = { include: [{}], exclude: [] };
        expect(approvalBodyViolations(body)).toHaveLength(2);
    });

    it('passes the contract for a weight commitment only with one step at 100 percent', () => {
        const body = buildRebateAgreementBody(
            {
                ...facts,
                metric: 'commitment-fulfilment',
                scale: [{ threshold: 100, ratePercent: 3 }],
                goalAmount: null,
                goalPartnerCommitmentUuid: '77777777-7777-4777-8777-777777777777',
                commitmentTarget: { value: 1_250.5, unit: 'kg' },
            },
            options,
        );
        expect(approvalBodyViolations(body)).toEqual([]);
        body.rebateAgreement.scale = [{ threshold: 90, ratePercent: 3 }];
        expect(approvalBodyViolations(body)).toHaveLength(1);
    });

    it('sends the recipient in its own field and omits it when unnamed', () => {
        const sent = buildRebateAgreementBody(facts, options);
        expect(sent.rebateAgreement.recipient).toEqual({ id: 'cp-1', name: 'Office' });
        expect(approvalBodyViolations(sent)).toEqual([]);
        const unnamed = buildRebateAgreementBody({ ...facts, recipient: null }, options);
        expect(unnamed.rebateAgreement).not.toHaveProperty('recipient');
    });

    it('sends the highest rate of the scale, not the last one', () => {
        const { facts: sent } = buildRebateAgreementBody(facts, options).rebateAgreement;
        expect(sent.maxRatePercent).toBe(4.5);
    });

    it('estimates the concession from the goal, capped by the limit, the limit alone, else unknown', () => {
        expect(concessionEstimate(FLAT, 'whole-turnover', 1_000_000, null)).toBe(45_000);
        expect(concessionEstimate(FLAT, 'whole-turnover', null, 1_000_000)).toBe(1_000_000);
        expect(concessionEstimate(FLAT, 'whole-turnover', 1_000_000, 30_000)).toBe(30_000);
        expect(concessionEstimate(FLAT, 'whole-turnover', 1_000_000, 90_000)).toBe(45_000);
        expect(concessionEstimate(FLAT, 'whole-turnover', null, null)).toBeNull();
        const body = buildRebateAgreementBody({ ...facts, goalAmount: null }, options);
        expect(body.rebateAgreement.facts.concessionEstimate).toBeNull();
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('keeps the goal a figure or a commitment, never both', () => {
        const goal = '44444444-4444-4444-8444-444444444444';
        const body = buildRebateAgreementBody(
            {
                ...facts,
                goalAmount: null,
                goalPartnerCommitmentUuid: goal,
                goalSnapshotAmount: 2_000_000,
            },
            options,
        );
        expect(body.rebateAgreement.facts.concessionEstimate).toBe(90_000);
        expect(body.rebateAgreement).toMatchObject({ goalAmount: null, goalCommitmentId: goal });
        expect(approvalBodyViolations(body)).toEqual([]);
        const both = {
            ...body,
            rebateAgreement: { ...body.rebateAgreement, goalAmount: 10 },
        };
        expect(approvalBodyViolations(both).join()).toContain('goalAmount and goalCommitmentId');
    });

    it('counts the period inclusively and bounds the scope size', () => {
        expect(periodDays('2027-03-01', '2027-03-01')).toBe(1);
        expect(periodDays('2028-02-01', '2028-02-29')).toBe(29);
        const body = buildRebateAgreementBody({ ...facts, scopeSize: 5_000_000 }, options);
        expect(body.rebateAgreement.scopeSize).toBe(1_000_000);
    });

    it('is refused by the contract when the highest rate is not the stated one', () => {
        const body = buildRebateAgreementBody(facts, options);
        const wrong = {
            ...body,
            rebateAgreement: {
                ...body.rebateAgreement,
                facts: { ...body.rebateAgreement.facts, maxRatePercent: 3 },
            },
        };
        expect(approvalBodyViolations(wrong).join()).toContain('maxRatePercent');
    });
});

describe('an assortment agreement', () => {
    const terms = {
        target: 1,
        items: [
            { kind: 'product' as const, erpId: 'p-1', name: 'Item' },
            { kind: 'brand' as const, erpId: 'p-1', name: 'Brand' },
        ],
    };
    const assortment: RebateAgreementFacts = {
        ...facts,
        metric: 'assortment',
        scale: [{ threshold: 0, ratePercent: 2 }],
        goalAmount: null,
        assortment: terms,
    };
    const violations = (patch: Record<string, unknown>): string[] => {
        const body = buildRebateAgreementBody(assortment, options);
        return approvalBodyViolations({
            ...body,
            rebateAgreement: { ...body.rebateAgreement, ...patch },
        });
    };

    it('sends the items by ERP id and the target, and passes the contract', () => {
        expect(buildRebateAgreementBody(assortment, options).rebateAgreement).toMatchObject({
            metric: 'assortment',
            assortmentItems: [
                { kind: 'product', id: 'p-1', name: 'Item' },
                { kind: 'brand', id: 'p-1', name: 'Brand' },
            ],
            assortmentTarget: 1,
        });
        expect(violations({})).toEqual([]);
    });

    it.each([
        ['items on turnover', { metric: 'turnover' }],
        ['no target', { assortmentTarget: null }],
        ['target above the items', { assortmentTarget: 3 }],
        [
            'a repeated position',
            {
                assortmentItems: [
                    { kind: 'product', id: 'p-1', name: 'A' },
                    { kind: 'product', id: 'p-1', name: 'B' },
                ],
            },
        ],
    ])('refuses %s', (_name, patch) => {
        expect(violations(patch)).toHaveLength(1);
    });

    it('sends the approver facts: number, flag, planned effect in minor units, commitments', () => {
        const body = buildRebateAgreementBody(
            {
                ...facts,
                belowFloorAllowed: true,
                hasCommitments: true,
                fundingOwnPercent: 40,
                fundingSupplierPercent: 60,
            },
            { ...options, managerPublicUrl: 'https://manager.example.com' },
        );
        expect(body.rebateAgreement.approverFacts).toEqual({
            agreementNumber: '1000000012',
            belowFloorAllowed: true,
            plannedEffect: 45_000,
            hasCommitments: true,
            fundingOwnPercent: 40,
            fundingSupplierPercent: 60,
        });
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.documentUrl).toBe(
            `https://manager.example.com/commercial-terms/rebate-agreements/${facts.agreementUuid}`,
        );
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('links the partner page; the agreement page travels as documentUrl (Work 7.0.0)', () => {
        const body = buildRebateAgreementBody(facts, {
            ...options,
            managerPublicUrl: 'https://manager.example.com',
        });
        expect(body.links).toEqual([
            { kind: 'partner', url: 'https://manager.example.com/partners/7' },
        ]);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(buildRebateAgreementBody(facts, options).links).toBeUndefined();
    });

    it('sends a null planned effect, never zero, when nothing can be estimated or it is zero', () => {
        const unknown = buildRebateAgreementBody({ ...facts, goalAmount: null }, options);
        expect(unknown.rebateAgreement.approverFacts.plannedEffect).toBeNull();
        const zero = buildRebateAgreementBody({ ...facts, limitAmount: 0 }, options);
        expect(zero.rebateAgreement.approverFacts.plannedEffect).toBeNull();
        expect(approvalBodyViolations(zero)).toEqual([]);
    });
});

describe('progressive concession estimate', () => {
    const scale = [
        { threshold: 100_000, ratePercent: 2 },
        { threshold: 500_000, ratePercent: 4 },
    ];

    it('counts each step on its own part of the goal, capped by the limit', () => {
        expect(concessionEstimate(scale, 'progressive', 1_000_000, null)).toBe(28_000);
        expect(concessionEstimate(scale, 'progressive', 1_000_000, 10_000)).toBe(10_000);
        expect(concessionEstimate(scale, 'whole-turnover', 1_000_000, null)).toBe(40_000);
        expect(concessionEstimate(scale, 'progressive', null, 5_000)).toBe(5_000);
    });
});
