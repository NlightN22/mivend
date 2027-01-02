import { describe, expect, it } from 'vitest';

import {
    PLAN_APPROVAL_TYPE,
    buildPlanRequestBody,
    gramsToKilograms,
    minorToDecimal,
    moneyMetricOf,
    type PartFacts,
} from '../../plan/plan-request-body';
import { planPlanOutcome } from '../../plan/plan-request-sender.service';
import { approvalBodyViolations } from '../../request-contract/request-contract';
import { planPartNumber } from '../../../../sales-planning/src/types';

const facts: PartFacts = {
    partId: 3,
    partUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    partRevision: 2,
    partNumber: '0010000007-01-04',
    partKind: 'head',
    versionId: 5,
    planId: 14,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    basis: 'sales',
    justification: null,
    departmentErpId: 'department-1',
    departmentName: 'Department 1',
    subjectName: 'Ann Head',
    submitterErpId: 'head-1',
    currency: 'RUB',
    metric: 'turnover',
    factSource: 'turnover',
    unit: 'money',
    amountMinor: 123_456_789,
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('minorToDecimal', () => {
    it('writes exact decimal strings', () => {
        expect(minorToDecimal(123_456_789)).toBe('1234567.89');
        expect(minorToDecimal(5)).toBe('0.05');
        expect(minorToDecimal(0)).toBe('0.00');
        expect(minorToDecimal(-250)).toBe('-2.50');
    });
});

describe('gramsToKilograms', () => {
    it('writes exact kilograms with three decimals', () => {
        expect(gramsToKilograms(1_234_567)).toBe('1234.567');
        expect(gramsToKilograms(5)).toBe('0.005');
        expect(gramsToKilograms(0)).toBe('0.000');
        expect(gramsToKilograms(-2500)).toBe('-2.500');
        expect(() => gramsToKilograms(1.5)).toThrow('whole grams');
    });
});

describe('buildPlanRequestBody', () => {
    it('sends a weight part as weight-kg in kilograms with no unit, valid for the contract', () => {
        for (const amountMinor of [1_234_567, 0, -2500]) {
            const body = buildPlanRequestBody(
                { ...facts, metric: 'my-kg-kpi', unit: 'weight_kg', amountMinor },
                options,
            );
            expect(body.salesPlan.totals).toEqual([
                { metric: 'weight-kg', amount: gramsToKilograms(amountMinor) },
            ]);
            expect(approvalBodyViolations(body)).toEqual([]);
        }
    });

    it('refuses a weight total with a fourth decimal or a second weight total', () => {
        const body = buildPlanRequestBody(
            { ...facts, metric: 'my-kg-kpi', unit: 'weight_kg', amountMinor: 1000 },
            options,
        );
        const total = { metric: 'weight-kg', amount: '1.2345' };
        expect(
            approvalBodyViolations({ ...body, salesPlan: { ...body.salesPlan, totals: [total] } }),
        ).not.toEqual([]);
        const twice = [body.salesPlan.totals[0], body.salesPlan.totals[0]];
        expect(
            approvalBodyViolations({ ...body, salesPlan: { ...body.salesPlan, totals: twice } }),
        ).not.toEqual([]);
    });

    it('keys the approval by the part uuid and its revision, initiated by the submitter', () => {
        const body = buildPlanRequestBody(facts, options);
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: PLAN_APPROVAL_TYPE,
            documentId: facts.partUuid,
            documentVersion: 2,
            initiator: { system: 'erp', id: 'head-1' },
            participants: { manager: { system: 'erp', id: 'head-1' } },
            documentUrl: 'https://manager.example.com/sales-plans/14',
        });
        expect(body.salesPlan).toMatchObject({
            number: '0010000007-01-04',
            scope: { kind: 'head', subjectName: 'Ann Head' },
            department: { id: 'department-1', name: 'Department 1' },
            totals: [{ metric: 'turnover', amount: '1234567.89' }],
        });
    });

    it('sends a count as active-customers, an integer string, valid for the contract', () => {
        const body = buildPlanRequestBody(
            { ...facts, metric: 'my-count-kpi', unit: 'count', amountMinor: 42 },
            options,
        );
        expect(body.salesPlan.totals).toEqual([{ metric: 'active-customers', amount: '42' }]);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it('refuses a count the contract cannot take instead of sending a wrong figure', () => {
        for (const amountMinor of [-1, 1_000_000_000, 1.5]) {
            expect(() =>
                buildPlanRequestBody({ ...facts, unit: 'count', amountMinor }, options),
            ).toThrow('active customers');
        }
    });

    it('numbers a part so that the pinned contract accepts the request', () => {
        for (const ordinal of [1, 9, 10, 100]) {
            const partNumber = planPartNumber('0010000007', 1, ordinal);
            const body = buildPlanRequestBody({ ...facts, partNumber }, options);
            expect(approvalBodyViolations(body)).toEqual([]);
        }
    });

    it('leaves out the document link unless the portal address is https, and an empty justification', () => {
        const body = buildPlanRequestBody(facts, {
            sourceId: 'mivend',
            managerPublicUrl: 'http://x.example.com',
        });
        expect(body.documentUrl).toBeUndefined();
        expect(body.salesPlan.justification).toBeUndefined();
    });
});

describe('planPlanOutcome', () => {
    const row = { retryCount: 0, firstFailedAt: null };
    const now = new Date('2026-11-29T10:00:00Z');

    it('waits for the decision after an accepted request', () => {
        const plan = planPlanOutcome(row, { kind: 'accepted', approvalId: 'a-1' }, now);
        expect(plan).toMatchObject({
            status: 'accepted',
            approvalId: 'a-1',
            sent: true,
            decision: null,
        });
    });

    it('approves at once when the service says no approval is required', () => {
        const plan = planPlanOutcome(row, { kind: 'not-required', approvalId: null }, now);
        expect(plan).toMatchObject({ status: 'completed', decision: 'approved' });
    });

    it('returns the part to its author on a terminal answer, which is what an unknown kind gets', () => {
        const plan = planPlanOutcome(
            row,
            { kind: 'terminal', httpStatus: 400, error: 'HTTP 400' },
            now,
        );
        expect(plan).toMatchObject({ status: 'failed', decision: 'returned', httpStatus: 400 });
    });

    it('queues a retry on a server error and gives up after the wall-clock budget', () => {
        const retry = planPlanOutcome(
            row,
            { kind: 'retry', httpStatus: 503, error: 'HTTP 503' },
            now,
            () => 0.5,
        );
        expect(retry).toMatchObject({ status: 'queued', retryCount: 1, decision: null });
        expect(retry.nextRetryAt?.getTime()).toBeGreaterThan(now.getTime());
        const old = { retryCount: 9, firstFailedAt: new Date(now.getTime() - 25 * 3_600_000) };
        const gaveUp = planPlanOutcome(
            old,
            { kind: 'retry', httpStatus: 503, error: 'HTTP 503' },
            now,
        );
        expect(gaveUp).toMatchObject({ status: 'failed', decision: 'returned' });
    });
});

describe('sales-plan.approval body of a money part by fact source', () => {
    const custom = { ...facts, metric: 'custom-money-kpi' };

    it.each([
        ['turnover', 'turnover'],
        ['gross-profit', 'gross-profit'],
    ])('sends a custom KPI on the %s fact source as %s', (factSource, metric) => {
        const body = buildPlanRequestBody({ ...custom, factSource }, options);
        expect(body.salesPlan.totals).toEqual([{ metric, amount: '1234567.89' }]);
        expect(approvalBodyViolations(body)).toEqual([]);
    });

    it.each([null, 'activeUnits', 'sold-weight', 'unknown'])(
        'refuses a money KPI with fact source %s before anything is sent',
        factSource => {
            expect(() => buildPlanRequestBody({ ...custom, factSource }, options)).toThrow(
                expect.objectContaining({ extensions: { code: 'PLAN_KPI_NOT_APPROVABLE' } }),
            );
        },
    );

    it('leaves count and weight parts independent of the fact source', () => {
        for (const unit of ['count', 'weight_kg']) {
            const body = buildPlanRequestBody(
                { ...custom, unit, factSource: null, amountMinor: 5 },
                options,
            );
            expect(approvalBodyViolations(body)).toEqual([]);
        }
    });
});

describe('moneyMetricOf', () => {
    it('knows only the own keys of the source map', () => {
        expect(moneyMetricOf('turnover')).toBe('turnover');
        expect(moneyMetricOf('constructor')).toBeNull();
        expect(moneyMetricOf('toString')).toBeNull();
        expect(moneyMetricOf(null)).toBeNull();
    });
});

describe('sales-plan.approval body of a company part', () => {
    const company: PartFacts = {
        ...facts,
        partKind: 'company',
        departmentErpId: 'org-1',
        departmentName: 'Alpha',
        subjectName: 'Alpha',
        companyTotals: [
            { metric: 'turnover', factSource: 'turnover', unit: 'money', amountMinor: 100_000 },
            { metric: 'profit', factSource: 'gross-profit', unit: 'money', amountMinor: 2_500 },
            { metric: 'turnover-brand', factSource: 'turnover', unit: 'money', amountMinor: 1 },
            { metric: 'no-source', factSource: null, unit: 'money', amountMinor: 7 },
            { metric: 'acb', factSource: 'activeUnits', unit: 'count', amountMinor: 12 },
        ],
    };

    it('sends the company scope and its contract totals and passes the pinned schema', () => {
        const body = buildPlanRequestBody(company, options);
        expect(approvalBodyViolations(body)).toEqual([]);
        expect(body.salesPlan).toMatchObject({
            scope: { kind: 'company', subjectName: 'Alpha' },
            department: { id: 'org-1', name: 'Alpha' },
            totals: [
                { metric: 'turnover', amount: '1000.00' },
                { metric: 'gross-profit', amount: '25.00' },
                { metric: 'active-customers', amount: '12' },
            ],
        });
    });

    it('takes the first KPI of a metric and skips money KPIs with no fact source', () => {
        const totals = buildPlanRequestBody(company, options).salesPlan.totals;
        expect(totals.filter(total => total.metric === 'turnover')).toHaveLength(1);
        expect(totals).toHaveLength(3);
    });

    it('refuses a company that has no KPI the contract totals', () => {
        const none = { ...company, companyTotals: [company.companyTotals![3]] };
        expect(() => buildPlanRequestBody(none, options)).toThrow(
            expect.objectContaining({ extensions: { code: 'PLAN_COMPANY_NO_TOTALS' } }),
        );
    });
});
