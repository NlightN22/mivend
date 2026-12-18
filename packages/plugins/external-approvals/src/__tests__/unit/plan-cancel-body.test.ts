import { describe, expect, it } from 'vitest';

import { buildPlanCancelBody, type PlanCancelFacts } from '../../plan-cancel/plan-cancel-body';
import { approvalBodyViolations } from '../../request-contract/request-contract';

const facts: PlanCancelFacts = {
    cancellationId: 1,
    cancellationNumber: '0010000007',
    revision: 2,
    reason: 'The range moved',
    versionUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    versionNumber: '0010000001-03',
    planId: 5,
    periodStart: '2026-01-01',
    periodEnd: '2026-12-31',
    scopeKind: 'department',
    departmentErpId: 'dep-1',
    departmentName: 'Department 1',
    initiatorErpId: 'staff-1',
    currency: 'RUB',
    totals: [
        { metric: 'turnover', amountMinor: 123456 },
        { metric: 'gross-profit', amountMinor: -50 },
    ],
    activeCustomers: null,
    customerCount: 4,
    productTerritoryCount: 2,
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('sales-plan.cancellation body', () => {
    it('carries the revision, the totals with a currency, the composition and the plan link', () => {
        const body = buildPlanCancelBody(facts, options);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body).toMatchObject({
            approvalType: 'sales-plan.cancellation',
            documentId: facts.versionUuid,
            documentVersion: 2,
            documentNumber: '0010000007',
            currency: 'RUB',
            salesPlanCancellation: {
                number: '0010000001-03',
                totals: [
                    { metric: 'turnover', amount: '1234.56' },
                    { metric: 'gross-profit', amount: '-0.50' },
                ],
                composition: { customerCount: 4, productTerritoryCount: 2 },
                planUrl: 'https://manager.example.com/sales-plans/5',
            },
        });
    });

    it('adds the count total beside the money totals, never summed with them', () => {
        const body = buildPlanCancelBody({ ...facts, activeCustomers: 120 }, options);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlanCancellation.totals).toEqual([
            { metric: 'turnover', amount: '1234.56' },
            { metric: 'gross-profit', amount: '-0.50' },
            { metric: 'active-customers', amount: '120' },
        ]);
        expect(body.currency).toBe('RUB');
    });

    it('needs no currency when the only total is a count', () => {
        const body = buildPlanCancelBody({ ...facts, totals: [], activeCustomers: 0 }, options);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body).not.toHaveProperty('currency');
        expect(body.salesPlanCancellation.totals).toEqual([
            { metric: 'active-customers', amount: '0' },
        ]);
    });

    it('is refused by the contract when a count total carries decimals or a minus', () => {
        const body = buildPlanCancelBody({ ...facts, totals: [], activeCustomers: 5 }, options);
        for (const amount of ['5.00', '-5', '1000000000']) {
            const bad = structuredClone(body);
            bad.salesPlanCancellation.totals![0].amount = amount;
            expect(approvalBodyViolations(bad)).not.toEqual([]);
        }
    });

    it('sends no currency without totals, no territory count without a territory, no insecure link', () => {
        const body = buildPlanCancelBody(
            { ...facts, totals: [], productTerritoryCount: null },
            { sourceId: 'mivend', managerPublicUrl: 'http://127.0.0.1:5000' },
        );
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body).not.toHaveProperty('currency');
        expect(body).not.toHaveProperty('documentUrl');
        expect(body.salesPlanCancellation).not.toHaveProperty('totals');
        expect(body.salesPlanCancellation).not.toHaveProperty('planUrl');
        expect(body.salesPlanCancellation.composition).toEqual({ customerCount: 4 });
    });
});

describe('sales-plan.cancellation body of a company plan', () => {
    it('carries the company scope and passes the pinned schema', () => {
        const body = buildPlanCancelBody(
            {
                ...facts,
                scopeKind: 'company',
                departmentErpId: 'org-1',
                departmentName: 'Alpha, Beta',
                customerCount: 0,
                productTerritoryCount: null,
            },
            options,
        );
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlanCancellation).toMatchObject({
            department: { id: 'org-1', name: 'Alpha, Beta' },
            scope: { kind: 'company', subjectName: 'Alpha, Beta' },
        });
    });
});
