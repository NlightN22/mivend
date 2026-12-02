import { describe, expect, it } from 'vitest';

import { planOutcome } from '../../outcome-plan';
import type { ClaimedRequest } from '../../outcome-plan';
import { mapResponse } from '../../response-mapping';
import {
    RETRY_BACKOFF_MAX_MS,
    RETRY_WALL_CLOCK_BUDGET_MS,
    backoffMs,
    decideRetry,
} from '../../retry-policy';

const row: ClaimedRequest = {
    id: 1,
    orderId: 7,
    orderUuid: 'u',
    idempotencyKey: 'k',
    requestBody: {},
    retryCount: 0,
    firstFailedAt: null,
};
const now = new Date('2026-11-29T10:00:00Z');
const id = '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';

describe('mapResponse', () => {
    it('maps the documented successes', () => {
        expect(mapResponse(201, { approvalId: id, state: 'in-progress' })).toEqual({
            kind: 'accepted',
            approvalId: id,
        });
        expect(mapResponse(201, { approvalId: id, state: 'not-required' })).toEqual({
            kind: 'not-required',
            approvalId: id,
        });
        expect(mapResponse(200, null)).toEqual({ kind: 'accepted', approvalId: null });
        expect(mapResponse(200, { approvalId: id, state: 'in-progress' })).toMatchObject({
            kind: 'accepted',
        });
    });

    it('treats 400, 409 and other 4xx as terminal', () => {
        for (const status of [400, 409, 403, 404]) {
            expect(mapResponse(status, { message: 'bad' })).toMatchObject({
                kind: 'terminal',
                httpStatus: status,
            });
        }
    });

    it('retries 5xx, 401 (key configuration), 408 and 429', () => {
        for (const status of [500, 503, 401, 408, 429]) {
            expect(mapResponse(status, null)).toMatchObject({ kind: 'retry', httpStatus: status });
        }
    });

    it('shows a 401 as plain HTTP 401 and a 403 as terminal', () => {
        expect(mapResponse(401, { message: 'x' })).toMatchObject({ error: 'HTTP 401' });
        expect(mapResponse(403, null)).toMatchObject({ kind: 'terminal', httpStatus: 403 });
    });

    it('does not accept a 201 with an unknown shape', () => {
        expect(mapResponse(201, {})).toMatchObject({ kind: 'terminal' });
    });
});

describe('retry policy', () => {
    it('doubles up to the cap with bounded jitter', () => {
        expect(backoffMs(1, () => 0.5)).toBe(30_000);
        expect(backoffMs(3, () => 0.5)).toBe(120_000);
        expect(backoffMs(30, () => 1)).toBeLessThanOrEqual(RETRY_BACKOFF_MAX_MS * 1.2);
    });

    it('gives up only after the wall-clock budget', () => {
        const start = new Date(now.getTime() - RETRY_WALL_CLOCK_BUDGET_MS + 1000);
        expect(decideRetry(now, start, 2).give).toBe('retry');
        expect(
            decideRetry(now, new Date(now.getTime() - RETRY_WALL_CLOCK_BUDGET_MS - 1), 2).give,
        ).toBe('up');
    });
});

describe('planOutcome', () => {
    it('accepted keeps the order waiting', () => {
        const plan = planOutcome(row, { kind: 'accepted', approvalId: id }, now);
        expect(plan).toMatchObject({
            status: 'accepted',
            approvalId: id,
            sent: true,
            orderEvent: null,
        });
    });

    it('not-required releases the order state', () => {
        expect(planOutcome(row, { kind: 'not-required', approvalId: id }, now)).toMatchObject({
            status: 'not-required',
            orderEvent: 'not-required',
        });
    });

    it('terminal fails the row and needs a manager decision with a reason', () => {
        const plan = planOutcome(
            row,
            { kind: 'terminal', httpStatus: 400, error: 'HTTP 400 bad' },
            now,
        );
        expect(plan).toMatchObject({
            status: 'failed',
            httpStatus: 400,
            orderEvent: 'request-failed',
        });
        expect(plan.orderReason).toBe('REQUEST_FAILED');
        expect(plan.orderDetail).toBe('HTTP 400 bad');
    });

    it('retry re-queues with a backoff and keeps the first failure time', () => {
        const plan = planOutcome(
            row,
            { kind: 'retry', httpStatus: 503, error: 'HTTP 503' },
            now,
            () => 0.5,
        );
        expect(plan).toMatchObject({
            status: 'queued',
            retryCount: 1,
            firstFailedAt: now,
            orderEvent: null,
        });
        expect(plan.nextRetryAt?.getTime()).toBe(now.getTime() + 30_000);
    });

    it('retry past the budget fails like a terminal error', () => {
        const old = {
            ...row,
            retryCount: 9,
            firstFailedAt: new Date(now.getTime() - RETRY_WALL_CLOCK_BUDGET_MS - 1),
        };
        expect(
            planOutcome(old, { kind: 'retry', httpStatus: null, error: 'timeout' }, now),
        ).toMatchObject({
            status: 'failed',
            orderEvent: 'request-failed',
        });
    });
});
