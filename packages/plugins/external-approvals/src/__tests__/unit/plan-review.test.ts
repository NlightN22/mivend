import { describe, expect, it } from 'vitest';

import { expectLinkKinds } from '../fixtures/link-kinds';
import {
    buildPlanReviewBody,
    buildPlanReviewCloseBody,
    planReviewKey,
    rangeSummaryOf,
    reviewIdempotencyKey,
    type PlanReviewFacts,
} from '../../plan-review/plan-review-body';
import {
    MAX_PLANNER_REQUEUES,
    REQUEUE_AFTER_MS,
    planReview,
    type ReviewTaskState,
} from '../../plan-review/plan-review-plan';
import { actionTaskViolations } from '../../request-contract/request-contract';

const facts: PlanReviewFacts = {
    changeUuid: '6f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f',
    planId: 12,
    planNumber: '0010000012',
    ownerErpId: 'head-1',
    departmentErpId: 'dept-1',
    departmentName: 'North',
    territoryName: 'Primary A',
    productTerritoryName: 'Brand desk',
    effectiveFrom: '2026-12-03',
    products: 4,
    customers: 2,
    planAmountMinor: 123456,
    currency: 'RUB',
};
const input = {
    sourceId: 'mivend',
    managerPublicUrl: 'https://manager.example.com',
    businessKey: facts.changeUuid,
    revision: 1,
    facts,
};

describe('plan review body', () => {
    it('is a valid plan.review request with the owner as assignee and the revision form link', () => {
        const body = buildPlanReviewBody(input);
        expect(actionTaskViolations(body)).toEqual([]);
        expect(body).toMatchObject({
            kind: 'plan.review',
            businessKey: facts.changeUuid,
            assignee: { system: 'erp', id: 'head-1' },
            planReview: {
                planNumber: '0010000012',
                effectiveDate: '2026-12-03',
                planAmount: { amount: '1234.56', currency: 'RUB' },
                revisionFormUrl: 'https://manager.example.com/sales-plans/12',
            },
        });
        expect(body).not.toHaveProperty('items');
    });

    it('omits the link when the portal URL is not https, which the contract (6.46.0) refuses', () => {
        const body = buildPlanReviewBody({ ...input, managerPublicUrl: 'http://manager.local' });
        expect(body.planReview).not.toHaveProperty('revisionFormUrl');
        expect(actionTaskViolations(body).join()).toContain('revisionFormUrl');
    });

    it('keeps the summary within the 2000 characters and names the range', () => {
        const long = { ...facts, productTerritoryName: 'x'.repeat(5000) };
        expect(rangeSummaryOf(long).length).toBeLessThanOrEqual(2000);
        expect(rangeSummaryOf(facts)).toContain('4 products of 2 customers');
        expect(actionTaskViolations(buildPlanReviewBody({ ...input, facts: long }))).toEqual([]);
    });

    it('closes with closed true, a higher revision and no planReview', () => {
        const body = buildPlanReviewCloseBody({
            sourceId: 'mivend',
            businessKey: facts.changeUuid,
            revision: 2,
            ownerErpId: 'head-1',
        });
        expect(body).toMatchObject({ closed: true, revision: 2 });
        expect(body).not.toHaveProperty('planReview');
        expect(actionTaskViolations(body)).toEqual([]);
    });

    it.each([
        ['revised', undefined],
        ['reassigned', undefined],
        ['not-affected', 'stock only'],
    ] as const)('closes with the resolution %s within the contract', (resolution, reason) => {
        const body = buildPlanReviewCloseBody({
            sourceId: 'mivend',
            businessKey: facts.changeUuid,
            revision: 2,
            ownerErpId: 'head-1',
            resolution: { resolution, reason },
        });
        expect(body.resolution).toBe(resolution);
        expect(body.reason).toBe(reason);
        expect('reason' in body).toBe(reason !== undefined);
        expect(actionTaskViolations(body)).toEqual([]);
    });

    it.each([
        ['not-affected without a reason', { closed: true, resolution: 'not-affected' }],
        ['a blank reason', { closed: true, resolution: 'not-affected', reason: '  ' }],
        ['a reason without a resolution', { closed: true, reason: 'x' }],
        ['a resolution on an open task', { resolution: 'revised' }],
        ['an unknown resolution', { closed: true, resolution: 'done' }],
    ])('rejects %s', (_n, over) => {
        expect(actionTaskViolations({ ...buildPlanReviewBody(input), ...over })).not.toEqual([]);
    });

    it('uses the change uuid first and a counted suffix after, with a stable idempotency key per revision', () => {
        expect(planReviewKey(facts.changeUuid, 0)).toBe(facts.changeUuid);
        expect(planReviewKey(facts.changeUuid, 2)).toBe(`${facts.changeUuid}:2`);
        expect(planReviewKey(facts.changeUuid, 2).length).toBeLessThanOrEqual(128);
        expect(reviewIdempotencyKey('k', 1)).toBe(reviewIdempotencyKey('k', 1));
        expect(reviewIdempotencyKey('k', 1)).not.toBe(reviewIdempotencyKey('k', 2));
    });
});

describe('plan review against the contract', () => {
    const ok = (): Record<string, unknown> => ({ ...buildPlanReviewBody(input) });
    it.each([
        ['no assignee', (b: Record<string, unknown>) => delete b.assignee, 'assignee'],
        ['items present', (b: Record<string, unknown>) => (b.items = [{}]), 'items'],
        [
            'no planReview and not closed',
            (b: Record<string, unknown>) => delete b.planReview,
            'planReview',
        ],
        [
            'amount with 3 decimals',
            (b: Record<string, unknown>) =>
                ((b.planReview as Record<string, unknown>).planAmount = {
                    amount: '1.234',
                    currency: 'RUB',
                }),
            'amount',
        ],
        [
            'lower case currency',
            (b: Record<string, unknown>) =>
                ((b.planReview as Record<string, unknown>).planAmount = {
                    amount: '1.00',
                    currency: 'rub',
                }),
            'currency',
        ],
        [
            'bad date',
            (b: Record<string, unknown>) =>
                ((b.planReview as Record<string, unknown>).effectiveDate = '03.12.2026'),
            'effectiveDate',
        ],
        [
            'http link',
            (b: Record<string, unknown>) =>
                ((b.planReview as Record<string, unknown>).revisionFormUrl = 'http://x.test/a'),
            'revisionFormUrl',
        ],
    ])('rejects %s', (_n, mutate, flagged) => {
        const body = ok();
        mutate(body);
        expect(actionTaskViolations(body).join(' | ')).toContain(flagged);
    });

    it('refuses planReview and closed on territory.unassigned, which still needs items', () => {
        const base = {
            source: 'mivend',
            kind: 'territory.unassigned',
            businessKey: 'k',
            revision: 1,
            assignee: { system: 'erp', id: 'a' },
        };
        expect(actionTaskViolations(base)).not.toEqual([]);
        expect(actionTaskViolations({ ...base, items: [], closed: true })).not.toEqual([]);
        expect(actionTaskViolations({ ...base, items: [], planReview: {} })).not.toEqual([]);
    });
});

const state = (over: Partial<ReviewTaskState> = {}): ReviewTaskState => ({
    status: 'open',
    ownerErpId: 'head-1',
    sendStatus: 'idle',
    pendingCloses: false,
    rejected: false,
    plannerRequeues: 0,
    failedForMs: 0,
    ...over,
});

describe('planReview decision', () => {
    it('opens a task for a pending change with an owner and no task yet', () => {
        expect(planReview(null, true, 'head-1')).toEqual({ kind: 'open' });
        expect(planReview(null, true, null).kind).toBe('skip');
        expect(planReview(null, false, 'head-1').kind).toBe('skip');
    });
    it('sends one task per change: an open task is not sent again', () => {
        expect(planReview(state(), true, 'head-1')).toEqual({
            kind: 'skip',
            reason: 'sent-already',
        });
        expect(planReview(state({ sendStatus: 'queued' }), true, 'head-1').kind).toBe('skip');
        expect(planReview(state({ sendStatus: 'queued' }), false, 'head-1').kind).toBe('skip');
        const untried = state({ sendStatus: 'queued', untried: true });
        expect(planReview(untried, true, 'head-1').kind).toBe('skip');
        expect(planReview(untried, false, 'head-1').kind).toBe('close');
        expect(planReview(untried, true, 'head-2').kind).toBe('close');
    });
    it('closes when a covering revision removed the change from the pending list', () => {
        expect(planReview(state(), false, 'head-1')).toEqual({ kind: 'close' });
        expect(planReview(state({ sendStatus: 'sent' }), false, 'head-1').kind).toBe('skip');
        expect(planReview(state({ pendingCloses: true }), false, 'head-1').kind).toBe('skip');
    });
    it('closes the old task when the owner changed, then opens a new one', () => {
        expect(planReview(state(), true, 'head-2')).toEqual({ kind: 'close' });
        expect(planReview(state({ status: 'closed' }), true, 'head-2')).toEqual({ kind: 'open' });
    });
    it('does not reopen a closed task for the same owner', () => {
        expect(planReview(state({ status: 'closed' }), true, 'head-1').kind).toBe('skip');
    });
});

describe('planReview failures have a ceiling', () => {
    const failed = (over: Partial<ReviewTaskState> = {}): ReviewTaskState =>
        state({ sendStatus: 'failed', failedForMs: REQUEUE_AFTER_MS, ...over });

    it('requeues a transient failure only after the delay', () => {
        expect(planReview(failed(), true, 'head-1')).toEqual({ kind: 'requeue' });
        expect(planReview(failed({ failedForMs: 1000 }), true, 'head-1')).toEqual({
            kind: 'skip',
            reason: 'failed',
        });
    });

    it('terminal 4xx stays failed after several planner passes', () => {
        for (let pass = 0; pass < 10; pass += 1) {
            const row = failed({ rejected: true, plannerRequeues: pass });
            expect(planReview(row, true, 'head-1')).toEqual({ kind: 'skip', reason: 'failed' });
        }
    });

    it('stops requeuing a transient failure after the planner ceiling', () => {
        const last = failed({ plannerRequeues: MAX_PLANNER_REQUEUES - 1 });
        expect(planReview(last, true, 'head-1').kind).toBe('requeue');
        expect(
            planReview({ ...last, plannerRequeues: MAX_PLANNER_REQUEUES }, true, 'head-1').kind,
        ).toBe('skip');
    });

    it('failed close does not change revision: re-queued as it is or left failed, never a new close', () => {
        const closing = failed({ pendingCloses: true });
        expect(planReview(closing, false, 'head-1')).toEqual({ kind: 'requeue' });
        expect(planReview({ ...closing, rejected: true }, false, 'head-1')).toEqual({
            kind: 'skip',
            reason: 'failed',
        });
        expect(
            planReview({ ...closing, plannerRequeues: MAX_PLANNER_REQUEUES }, false, 'head-1').kind,
        ).toBe('skip');
    });
});

describe('Work 7.0.0 links (plan.review)', () => {
    it('names the plan as the document', () => {
        expectLinkKinds(buildPlanReviewBody(input), ['document']);
    });
});
