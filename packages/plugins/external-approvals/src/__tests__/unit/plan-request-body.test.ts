import { describe, expect, it } from 'vitest';

import { PLAN_APPROVAL_TYPE, buildPlanRequestBody } from '../../plan/plan-request-body';
import type { PlanFacts } from '../../plan/plan-request-body';
import { planPlanOutcome } from '../../plan/plan-request-sender.service';

const facts: PlanFacts = {
    versionUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    versionNumber: 2,
    planId: 14,
    planNumber: '0010000007',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    basis: 'sales',
    justification: null,
    departmentErpId: 'department-1',
    departmentName: 'Department 1',
    ownerErpId: 'manager-1',
    currency: 'RUB',
    totals: [{ metric: 'turnover', amountMinor: 123_456_789 }],
};
const options = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };

describe('buildPlanRequestBody', () => {
    it('keys the approval by the version uuid and its number, with decimal amounts', () => {
        const body = buildPlanRequestBody(facts, options);
        expect(body).toMatchObject({
            source: 'mivend',
            approvalType: PLAN_APPROVAL_TYPE,
            documentId: facts.versionUuid,
            documentVersion: 2,
            initiator: { system: 'erp', id: 'manager-1' },
            documentUrl: 'https://manager.example.com/sales-plans/14',
        });
        expect(body.salesPlan.number).toBe('0010000007-02');
        expect(body.salesPlan.totals).toEqual([{ metric: 'turnover', amount: 1_234_567.89 }]);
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

    it('returns the version to its author on a terminal answer', () => {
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
