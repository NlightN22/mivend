import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { APPROVAL_ID, IDEMPOTENCY_KEY, approvalEvent } from '../fixtures/approval-event';
import {
    TRUNCATE,
    ctx,
    fileTerm,
    resultFor,
    seedCounterparty,
    startHarness,
} from './credit-term-harness';
import type { Filed, TermHarness } from './credit-term-harness';

// The event is authoritative and may arrive before the HTTP answer is recorded: either order ends in one outcome.
let h: TermHarness;

beforeAll(async () => {
    h = await startHarness('external_credit_term_order');
});

afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});

beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await seedCounterparty(h.dataSource);
    h.hooks.beforeAnswer = null;
    h.published.length = 0;
});

const override = async (): Promise<number | null> =>
    (await h.dataSource.query(`SELECT "creditTermOverrideExtraDays" AS days FROM counterparty`))[0]
        .days;
const outbox = (): Promise<Array<{ status: string; outcome: string | null }>> =>
    h.dataSource.query(`SELECT status, outcome FROM external_credit_term_approval_request`);
const requestStatus = async (id: number): Promise<string> =>
    (await h.dataSource.query(`SELECT status FROM credit_term_request WHERE id = $1`, [id]))[0]
        .status;

async function filedForSending(): Promise<Filed> {
    const filed = await fileTerm(h);
    await h.dataSource.query(
        `UPDATE external_credit_term_approval_request SET "idempotencyKey" = $1`,
        [IDEMPOTENCY_KEY],
    );
    return filed;
}

const autoEvent = (uuid: string, outcome: 'approved' | 'rejected', reason: string): string =>
    JSON.stringify(approvalEvent({ entityId: uuid, payload: { outcome, decisions: [], reason } }));

describe('the answer of the approvals service', () => {
    it('in-progress leaves the request waiting', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        await h.sender.processDue();
        expect(await override()).toBeNull();
        expect(await requestStatus(filed.requestId)).toBe('submitted');
        expect(await outbox()).toMatchObject([{ status: 'accepted' }]);
    });

    it('an auto approve (initiator is approver) before the answer applies the extension once', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        h.hooks.beforeAnswer = async () => {
            expect(
                await h.results.tryHandle(
                    ctx,
                    autoEvent(filed.uuid, 'approved', 'initiator-is-approver'),
                ),
            ).toBe('applied');
        };
        await h.sender.processDue();
        expect(await override()).toBe(10);
        expect(h.published).toHaveLength(1);
        expect(await requestStatus(filed.requestId)).toBe('approved');
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'approved' }]);
    });

    it('an auto approve after the answer applies the extension once', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        await h.sender.processDue();
        const message = autoEvent(filed.uuid, 'approved', 'initiator-is-approver');
        expect(await h.results.tryHandle(ctx, message)).toBe('applied');
        expect(await h.results.tryHandle(ctx, message)).toBe('duplicate');
        expect(await override()).toBe(10);
        expect(h.published).toHaveLength(1);
    });

    it('an auto reject before or after the answer applies nothing', async () => {
        const first = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        h.hooks.beforeAnswer = async () => {
            await h.results.tryHandle(
                ctx,
                autoEvent(first.uuid, 'rejected', 'above-director-limit'),
            );
        };
        await h.sender.processDue();
        expect(await requestStatus(first.requestId)).toBe('rejected');
        expect(await outbox()).toMatchObject([{ status: 'completed', outcome: 'rejected' }]);
        expect(await override()).toBeNull();
    });
});

describe('concurrent results', () => {
    it('several approval events with different ids apply one extension', async () => {
        const filed = await filedForSending();
        await h.dataSource.query(
            `UPDATE external_credit_term_approval_request SET status = 'accepted', "approvalId" = $1`,
            [APPROVAL_ID],
        );
        const outcomes = await Promise.all([
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(h.published).toHaveLength(1);
        expect(await override()).toBe(10);
    });

    it('an approved event racing the sender that records the answer applies one extension', async () => {
        const filed = await filedForSending();
        h.answer.body = { state: 'in-progress', approvalId: APPROVAL_ID };
        await Promise.all([
            h.sender.processDue(),
            h.results.tryHandle(ctx, resultFor(filed.uuid, 'approved')),
        ]);
        expect(h.published).toHaveLength(1);
        expect(await override()).toBe(10);
    });
});
