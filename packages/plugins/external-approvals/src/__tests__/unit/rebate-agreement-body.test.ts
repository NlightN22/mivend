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
    scopeSize: 12,
    brandIds: [],
    categoryIds: [],
    goods: null,
    counterpartyScope: null,
    recipientName: 'Office',
    commitmentTarget: null,
    initiatorErpId: 'staff-1',
};
const options = { sourceId: 'mivend' };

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
                goalCommitmentUuid: '77777777-7777-4777-8777-777777777777',
                commitmentTarget: { value: 12.5, unit: 'ед.' },
                counterpartyScope: { id: 'scope-1', version: 2, count: 3 },
                goods: {
                    include: [{ brands: [{ id: 'm1', name: 'Марка' }] }],
                    exclude: [{ products: [{ id: 'p1', name: 'Болт' }], productsTotal: 1 }],
                },
            },
            options,
        );
        expect(body.rebateAgreement.counterpartyScope?.name).toBe(
            `Получатель бонуса: Office. Контрагенты соглашения № ${facts.number}`,
        );
        expect(approvalBodyViolations(body)).toEqual([]);
        body.rebateAgreement.goalCommitmentTarget = { value: 1.5, currency: 'RUB' };
        body.rebateAgreement.productConditions = { include: [{}], exclude: [] };
        expect(approvalBodyViolations(body)).toHaveLength(2);
    });

    it('names the recipient to the approver when every counterparty counts, within the contract', () => {
        const body = buildRebateAgreementBody(
            {
                ...facts,
                recipientName: 'Н'.repeat(300),
                counterpartyScope: { id: 'partner:p1', version: 1, count: 12, all: true },
            },
            options,
        );
        expect(body.rebateAgreement.counterpartyScope?.name).toMatch(/^Получатель бонуса: Н+$/);
        expect(body.rebateAgreement.counterpartyScope?.name).toHaveLength(200);
        expect(body.rebateAgreement.counterpartyScope).not.toHaveProperty('all');
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('sends the highest rate of the scale, not the last one', () => {
        const { facts: sent } = buildRebateAgreementBody(facts, options).rebateAgreement;
        expect(sent.maxRatePercent).toBe(4.5);
    });

    it('estimates the concession from the goal, capped by the limit, the limit alone, else unknown', () => {
        expect(concessionEstimate(4.5, 1_000_000, null)).toBe(45_000);
        expect(concessionEstimate(4.5, null, 1_000_000)).toBe(1_000_000);
        expect(concessionEstimate(4.5, 1_000_000, 30_000)).toBe(30_000);
        expect(concessionEstimate(4.5, 1_000_000, 90_000)).toBe(45_000);
        expect(concessionEstimate(4.5, null, null)).toBeNull();
        const body = buildRebateAgreementBody({ ...facts, goalAmount: null }, options);
        expect(body.rebateAgreement.facts.concessionEstimate).toBeNull();
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('keeps the goal a figure or a commitment, never both', () => {
        const goal = '44444444-4444-4444-8444-444444444444';
        const body = buildRebateAgreementBody(
            { ...facts, goalAmount: null, goalCommitmentUuid: goal },
            options,
        );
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
