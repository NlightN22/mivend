import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY, approvalEvent } from '../fixtures/approval-event';
import {
    TRUNCATE,
    ctx,
    fileGrant,
    resultFor,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { GrantHarness } from './grant-approval-harness';

// The event is authoritative and may arrive before the HTTP answer is recorded: either order ends in one outcome.
let h: GrantHarness;
let ids: string[];

beforeAll(async () => {
    h = await startHarness('external_grant_approval_order');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    ids = await seedCounterparties(h.dataSource);
    h.hooks.beforeAnswer = null;
});

const grantCount = async (): Promise<number> =>
    (await h.dataSource.query(`SELECT COUNT(*)::int AS count FROM discount_grant`))[0].count;
const outbox = (): Promise<Array<{ status: string; outcome: string | null }>> =>
    h.dataSource.query(`SELECT status, outcome FROM external_grant_approval_request`);
const requestStatus = async (id: number): Promise<string> =>
    (await h.dataSource.query(`SELECT status FROM discount_grant_request WHERE id = $1`, [id]))[0]
        .status;

async function filedForSending(over: Record<string, unknown> = {}) {
    const filed = await fileGrant(h, ids, over);
    await h.dataSource.query(`UPDATE external_grant_approval_request SET "idempotencyKey" = $1`, [
        IDEMPOTENCY_KEY,
    ]);
    return filed;
}

const autoEvent = (uuid: string, outcome: 'approved' | 'rejected', reason: string): string =>
    JSON.stringify(approvalEvent({ entityId: uuid, payload: { outcome, decisions: [], reason } }));

describe('the answer of the approvals service', () => {
    it('not-required creates the grant at once, with no event', async () => {
        const filed = await filedForSending();
        h.answer.status = 201;
        h.answer.body = { state: 'not-required', approvalId: APPROVAL_ID };
        await h.sender.processDue();
        expect(await grantCount()).toBe(1);
        expect(await requestStatus(filed.requestId)).toBe('approved');
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'approved' }]);
    });

    it('in-progress leaves the request waiting', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        await h.sender.processDue();
        expect(await grantCount()).toBe(0);
        expect(await requestStatus(filed.requestId)).toBe('submitted');
        expect(await outbox()).toMatchObject([{ status: 'accepted' }]);
    });

    it('an auto reject above the director limit that arrives before the answer is final', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        h.hooks.beforeAnswer = async () => {
            const message = autoEvent(filed.uuid, 'rejected', 'above-director-limit');
            expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        };
        await h.sender.processDue();
        expect(await requestStatus(filed.requestId)).toBe('rejected');
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'rejected' }]);
        expect(await grantCount()).toBe(0);
    });

    it('an auto reject that arrives after the answer gives the same result', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        await h.sender.processDue();
        const message = autoEvent(filed.uuid, 'rejected', 'above-director-limit');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await requestStatus(filed.requestId)).toBe('rejected');
    });

    it('an auto approve (initiator is approver) before the answer creates one grant', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        h.hooks.beforeAnswer = async () => {
            await h.results.tryHandle(
                ctx,
                autoEvent(filed.uuid, 'approved', 'initiator-is-approver'),
            );
        };
        await h.sender.processDue();
        expect(await grantCount()).toBe(1);
        expect(await requestStatus(filed.requestId)).toBe('approved');
    });

    it('an auto approve after the answer creates one grant', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        await h.sender.processDue();
        await h.results.tryHandle(ctx, autoEvent(filed.uuid, 'approved', 'initiator-is-approver'));
        expect(await grantCount()).toBe(1);
    });
});

describe('concurrent results', () => {
    it('two approval events with different ids create one grant', async () => {
        const filed = await filedForSending();
        await h.dataSource.query(
            `UPDATE external_grant_approval_request SET status = 'accepted', "approvalId" = $1`,
            [APPROVAL_ID],
        );
        const outcomes = await Promise.all([
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(await grantCount()).toBe(1);
    });

    it('an approved event racing the sender that records not-required creates one grant', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'not-required', approvalId: APPROVAL_ID };
        await Promise.all([
            h.sender.processDue(),
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
        ]);
        expect(await grantCount()).toBe(1);
    });
});
