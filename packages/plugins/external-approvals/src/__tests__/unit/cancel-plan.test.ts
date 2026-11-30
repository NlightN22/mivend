import { describe, expect, it } from 'vitest';

import { mapCancelResponse, planCancel } from '../../cancel-plan';
import type { ClaimedCancel } from '../../cancel-plan';
import { RETRY_WALL_CLOCK_BUDGET_MS } from '../../retry-policy';

const now = new Date('2026-01-01T10:00:00Z');
const row: ClaimedCancel = {
    id: 1,
    orderId: 7,
    approvalId: 'approval-1',
    cancelKey: '11111111-1111-4111-8111-111111111111',
    cancelReason: 'The order was cancelled',
    cancelRequestedAt: now,
    cancelRetryCount: 0,
};

describe('mapCancelResponse', () => {
    it('200 cancelled is done, any other 200 body is terminal', () => {
        expect(mapCancelResponse(200, { approvalId: 'a', state: 'cancelled' })).toEqual({
            kind: 'cancelled',
        });
        expect(mapCancelResponse(200, {})).toMatchObject({ kind: 'terminal' });
    });

    it('404 means the approval is gone: done', () => {
        expect(mapCancelResponse(404, null)).toEqual({ kind: 'cancelled' });
    });

    it('409 with outcome cancelled is done, with another outcome it is finished, without it terminal', () => {
        expect(mapCancelResponse(409, { outcome: 'cancelled' })).toEqual({ kind: 'cancelled' });
        expect(mapCancelResponse(409, { outcome: 'approved' })).toEqual({
            kind: 'finished',
            outcome: 'approved',
        });
        expect(mapCancelResponse(409, { detail: 'key reused' })).toMatchObject({
            kind: 'terminal',
            httpStatus: 409,
        });
    });

    it('retries server errors and throttling, other client errors are terminal', () => {
        for (const status of [500, 503, 429, 408, 401]) {
            expect(mapCancelResponse(status, null).kind).toBe('retry');
        }
        expect(mapCancelResponse(400, { message: 'bad reason' })).toMatchObject({
            kind: 'terminal',
            error: 'HTTP 400 bad reason',
        });
    });
});

describe('planCancel', () => {
    it('done on cancelled, done with the foreign outcome on finished', () => {
        expect(planCancel(row, { kind: 'cancelled' }, now)).toMatchObject({
            done: true,
            finishedOutcome: null,
        });
        expect(planCancel(row, { kind: 'finished', outcome: 'rejected' }, now)).toMatchObject({
            done: true,
            finishedOutcome: 'rejected',
        });
    });

    it('a retry schedules the next attempt and counts it', () => {
        const plan = planCancel(
            row,
            { kind: 'retry', httpStatus: 503, error: 'HTTP 503' },
            now,
            () => 0.5,
        );
        expect(plan).toMatchObject({ done: false, retryCount: 1, error: 'HTTP 503' });
        expect(plan.nextRetryAt!.getTime()).toBeGreaterThan(now.getTime());
    });

    it('gives up after the wall clock budget and on a terminal answer', () => {
        const late = new Date(now.getTime() + RETRY_WALL_CLOCK_BUDGET_MS + 1);
        const retry = { kind: 'retry' as const, httpStatus: 503, error: 'HTTP 503' };
        expect(planCancel(row, retry, late)).toMatchObject({ done: false, nextRetryAt: null });
        const terminal = { kind: 'terminal' as const, httpStatus: 400, error: 'HTTP 400' };
        expect(planCancel(row, terminal, now)).toMatchObject({ done: false, nextRetryAt: null });
    });
});
