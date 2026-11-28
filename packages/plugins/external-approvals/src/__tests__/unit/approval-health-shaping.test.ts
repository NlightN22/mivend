import { describe, expect, it } from 'vitest';

import { PROBLEM_LIST_LIMIT, shapeApprovalHealth } from '../../health/approval-health-shaping';
import type { ApprovalProblemRow } from '../../health/approval-health-shaping';

const problem = (orderId: number): ApprovalProblemRow => ({
    kind: 'FAILED_REQUEST',
    orderId,
    orderCode: `o-${orderId}`,
    requestNumber: null,
    httpStatus: 500,
    reasonCode: null,
    detail: null,
    since: new Date(0),
});

const empty = { requestRows: [], resultRows: [], oldestWaitingSeconds: null, problemRows: [] };

describe('shapeApprovalHealth', () => {
    it('splits completed requests by outcome and counts waiting as accepted', () => {
        const health = shapeApprovalHealth({
            ...empty,
            requestRows: [
                { status: 'accepted', outcome: null, count: 3 },
                { status: 'completed', outcome: 'approved', count: 5 },
                { status: 'completed', outcome: 'returned', count: 2 },
                { status: 'failed', outcome: null, count: 1 },
                { status: 'not-required', outcome: null, count: 4 },
            ],
        });
        expect(health.requests).toMatchObject({
            accepted: 3,
            waiting: 3,
            approved: 5,
            returned: 2,
            rejected: 0,
            cancelled: 0,
            failed: 1,
            notRequired: 4,
            queued: 0,
            sent: 0,
        });
    });

    it('does not count a manager override as waiting, failed or an outcome', () => {
        const health = shapeApprovalHealth({
            ...empty,
            requestRows: [{ status: 'completed', outcome: 'manager-approved', count: 2 }],
        });
        expect(health.requests).toMatchObject({
            waiting: 0,
            failed: 0,
            approved: 0,
            rejected: 0,
            returned: 0,
            cancelled: 0,
        });
    });

    it('never counts foreign results as errors', () => {
        const health = shapeApprovalHealth({
            ...empty,
            resultRows: [
                { status: 'applied', count: 7 },
                { status: 'stale', count: 2 },
                { status: 'rejected', count: 1 },
                { status: 'foreign', count: 40 },
            ],
        });
        expect(health.results).toMatchObject({ foreign: 40, rejected: 1, errors: 1 });
    });

    it('signals truncation when the extra row is present and drops it', () => {
        const rows = Array.from({ length: PROBLEM_LIST_LIMIT + 1 }, (_, i) => problem(i));
        const health = shapeApprovalHealth({ ...empty, problemRows: rows });
        expect(health.problems).toHaveLength(PROBLEM_LIST_LIMIT);
        expect(health.problemsTruncated).toBe(true);
        expect(
            shapeApprovalHealth({ ...empty, problemRows: rows.slice(1) }).problemsTruncated,
        ).toBe(false);
    });

    it('keeps a null oldest waiting age', () => {
        expect(shapeApprovalHealth(empty).oldestWaitingSeconds).toBeNull();
    });
});
