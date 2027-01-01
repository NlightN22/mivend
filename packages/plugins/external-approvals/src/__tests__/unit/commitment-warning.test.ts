import { describe, expect, it } from 'vitest';

import {
    buildCommitmentWarningBody,
    buildCommitmentWarningCloseBody,
    commitmentWarningKey,
    shortfallPercent,
    type CommitmentWarningFacts,
} from '../../commitment-warning/commitment-warning-body';
import { buildNonFulfilmentBody } from '../../commitment-non-fulfilment/non-fulfilment-body';
import { FORECAST_DAYS as TRACKING_FORECAST_DAYS } from '../../../../commitment-tracking/src/commitment-evaluation';
import { mapTaskResponse, planRecord } from '../../territory-task/territory-task-response';
import type { ClaimedEpisode } from '../../territory-task/territory-task-response';
import {
    FORECAST_DAYS,
    daysBetween,
    forecastCondition,
    planWarning,
    type WarningTaskState,
} from '../../commitment-warning/commitment-warning-plan';
import { actionTaskViolations } from '../../request-contract/request-contract';

const UUID = '6F1C2B9E-1D2A-4C3B-9E8F-0A1B2C3D4E5F';
const facts: CommitmentWarningFacts = {
    commitmentUuid: UUID,
    commitmentNumber: '0000000007',
    kind: 'amount',
    scope: 'all',
    target: '1000000.000',
    contractId: 3,
    partnerName: 'Partner A',
    counterpartyName: 'Customer 123',
    ownerErpId: 'manager-1',
    periodStart: '2026-01-01',
    periodEnd: '2026-12-31',
    forecastRatio: '0.8550',
};
const input = {
    sourceId: 'mivend',
    managerPublicUrl: 'https://manager.example.com',
    revision: 1,
    facts,
};

describe('commitment warning body', () => {
    it('keys by the lower-case uuid and the period end, and follows the contract shape', () => {
        const body = buildCommitmentWarningBody(input);
        expect(body?.businessKey).toBe(`${UUID.toLowerCase()}:2026-12-31`);
        expect(body?.commitmentWarning?.projectedShortfallPercent).toBe(14.5);
        expect(body?.documentUrl).toBe('https://manager.example.com/contracts/3');
        expect(actionTaskViolations(body)).toEqual([]);
    });

    it('rounds to one place and clamps to 0..100', () => {
        expect(shortfallPercent('0.9999')).toBe(0);
        expect(shortfallPercent('0.8333')).toBe(16.7);
        expect(shortfallPercent('-1.2')).toBe(100);
        expect(shortfallPercent('1.4')).toBe(0);
        expect(shortfallPercent(null)).toBeNull();
    });

    it('clips the text parts to the contract bounds and omits an empty counterparty name', () => {
        const body = buildCommitmentWarningBody({
            ...input,
            facts: { ...facts, partnerName: 'p'.repeat(300), counterpartyName: null },
        });
        expect(body?.commitmentWarning?.partnerName).toHaveLength(200);
        expect(body?.commitmentWarning).not.toHaveProperty('counterpartyName');
        expect(actionTaskViolations(body)).toEqual([]);
    });

    it('builds nothing without a manager, a partner name, a forecast or a public URL', () => {
        expect(
            buildCommitmentWarningBody({ ...input, facts: { ...facts, ownerErpId: null } }),
        ).toBeNull();
        expect(
            buildCommitmentWarningBody({
                ...input,
                facts: { ...facts, partnerName: null, counterpartyName: null },
            }),
        ).toBeNull();
        expect(
            buildCommitmentWarningBody({ ...input, facts: { ...facts, forecastRatio: null } }),
        ).toBeNull();
        expect(buildCommitmentWarningBody({ ...input, managerPublicUrl: undefined })).toBeNull();
    });

    it('closes with closed true and no payload part', () => {
        const body = buildCommitmentWarningCloseBody({
            sourceId: 'mivend',
            businessKey: commitmentWarningKey(UUID, '2026-12-31'),
            revision: 2,
            ownerErpId: 'manager-1',
            documentUrl: 'https://manager.example.com/contracts/3',
        });
        expect(body).toMatchObject({ closed: true, revision: 2 });
        expect(body).not.toHaveProperty('commitmentWarning');
        expect(actionTaskViolations(body)).toEqual([]);
    });

    it('is refused locally with a payload part on another kind or without one', () => {
        const body = buildCommitmentWarningBody(input);
        expect(actionTaskViolations({ ...body, kind: 'plan.review' })).not.toEqual([]);
        expect(actionTaskViolations({ ...body, commitmentWarning: undefined })).not.toEqual([]);
        expect(
            actionTaskViolations({
                ...body,
                commitmentWarning: { ...body?.commitmentWarning, projectedShortfallPercent: 101 },
            }),
        ).not.toEqual([]);
    });

    it('sends the same commitment uuid as the non-fulfilment documentId, the link Work closes by', () => {
        const warning = buildCommitmentWarningBody({
            ...input,
            facts: { ...facts, commitmentUuid: UUID.toLowerCase() },
        });
        const nonFulfilment = buildNonFulfilmentBody(
            {
                commitmentUuid: UUID.toLowerCase(),
                commitmentNumber: '0000000007',
                kind: 'amount',
                scope: 'all',
                target: '1000000',
                consumed: '500000',
                currency: 'RUB',
                contractId: 3,
                partnerName: 'Partner A',
                periodStart: '2026-01-01',
                periodEnd: '2026-12-31',
                managerErpId: 'manager-1',
                initiatorErpId: 'manager-1',
            },
            1,
            { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' },
        );
        expect(warning?.commitmentWarning?.commitmentId).toBe(nonFulfilment?.documentId);
    });
});

const open: WarningTaskState = {
    status: 'open',
    sendStatus: 'idle',
    sentPercent: 20,
    rejected: false,
    untried: false,
    plannerRequeues: 0,
    failedForMs: 0,
};

describe('commitment warning plan', () => {
    const warn = { warn: true, percent: 20, filed: false };
    it('opens once, not after a filing or without the condition', () => {
        expect(planWarning(null, warn)).toBe('open');
        expect(planWarning(null, { ...warn, filed: true })).toBe('skip');
        expect(planWarning(null, { ...warn, warn: false })).toBe('skip');
    });

    it('updates only on a change of at least one point', () => {
        expect(planWarning(open, { ...warn, percent: 20.9 })).toBe('skip');
        expect(planWarning(open, { ...warn, percent: 21 })).toBe('update');
        expect(planWarning(open, { ...warn, percent: 15.5 })).toBe('update');
    });

    it('closes when the condition ends, and sends nothing after a filing', () => {
        expect(planWarning(open, { ...warn, warn: false })).toBe('close');
        expect(planWarning(open, { ...warn, warn: false, filed: true })).toBe('skip');
        expect(planWarning(open, { ...warn, percent: 40, filed: true })).toBe('skip');
    });

    it('never reopens a closed task, drops an unsent one locally and requeues a stale failure', () => {
        expect(planWarning({ ...open, status: 'closed' }, warn)).toBe('skip');
        const untried = { ...open, sendStatus: 'queued' as const, untried: true };
        expect(planWarning(untried, { ...warn, warn: false })).toBe('close-local');
        expect(planWarning({ ...untried, untried: false }, { ...warn, warn: false })).toBe('skip');
        const failed = { ...open, sendStatus: 'failed' as const, failedForMs: 2 * 3_600_000 };
        expect(planWarning(failed, warn)).toBe('requeue');
        expect(planWarning({ ...failed, rejected: true }, warn)).toBe('skip');
    });

    it('judges the forecast condition like the commitment tracking', () => {
        const base = {
            live: true,
            state: 'BEHIND',
            forecastRatio: '0.9',
            periodEnd: '2026-12-31',
            today: '2026-12-24',
        };
        expect(forecastCondition(base)).toBe(true);
        expect(forecastCondition({ ...base, today: '2026-12-23' })).toBe(false);
        expect(forecastCondition({ ...base, today: '2027-01-01' })).toBe(false);
        expect(forecastCondition({ ...base, state: 'GRACE' })).toBe(false);
        expect(forecastCondition({ ...base, forecastRatio: '1' })).toBe(false);
        expect(forecastCondition({ ...base, live: false })).toBe(false);
        expect(daysBetween('2026-12-24', '2026-12-31')).toBe(7);
    });
});

describe('commitment warning sender answers', () => {
    const row: ClaimedEpisode = {
        id: 1,
        taskKind: 'commitment.warning' as ClaimedEpisode['taskKind'],
        subjectErpId: 'manager-1',
        subjectKind: 'assignee',
        revision: 2,
        idempotencyKey: 'k:r2',
        pendingBody: {},
        pendingHash: 'h',
        pendingCloses: false,
        retryCount: 0,
        firstFailedAt: null,
    };
    const now = new Date('2026-12-28T00:00:00Z');

    it('closes the row with the outcome when the task was finished in Work, and never reopens it', () => {
        const plan = planRecord(row, mapTaskResponse(409, { outcome: 'completed' }), now);
        expect(plan).toMatchObject({
            status: 'closed',
            closedOutcome: 'completed',
            sendStatus: 'idle',
            clearPending: true,
        });
        const closed = { status: 'closed' as const, sendStatus: 'idle' as const };
        const state = { ...closed, sentPercent: 20, rejected: false, untried: false };
        const situation = { warn: true, percent: 40, filed: false };
        expect(planWarning({ ...state, plannerRequeues: 0, failedForMs: 0 }, situation)).toBe(
            'skip',
        );
    });

    it('keeps one forecast window in the commitment tracking and here', () => {
        expect(FORECAST_DAYS).toBe(TRACKING_FORECAST_DAYS);
    });
});
