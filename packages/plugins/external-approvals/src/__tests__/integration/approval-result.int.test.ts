import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { handleResultMessage } from '../../approval-result.service';
import type { ResultMessage } from '../../approval-result.service';
import type { ClaimedRequest, OutcomePlan } from '../../outcome-plan';
import { planOutcome } from '../../outcome-plan';
import { SqlRequestOutbox } from '../../request-outbox.store';
import {
    addRequest,
    closeHarness,
    h,
    message,
    openHarness,
    seed,
    truncateAll,
} from './result-pg-harness';
import type { Seed } from './result-pg-harness';

const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };

function senderAnswer(s: Seed): [ClaimedRequest, OutcomePlan] {
    const claimed = {
        id: 1,
        orderId: s.orderId,
        orderUuid: s.orderUuid,
        idempotencyKey: s.key,
        requestBody: {},
        retryCount: 0,
        firstFailedAt: null,
    };
    return [
        claimed,
        planOutcome(claimed, { kind: 'accepted', approvalId: s.approvalId }, new Date()),
    ];
}

const handle = (m: ResultMessage) => handleResultMessage(h.store, bus as never, ctx, m);
const results = (): Promise<Array<{ status: string }>> =>
    h.dataSource.query(`SELECT status FROM external_approval_result ORDER BY id`);
const orderState = async (s: Seed): Promise<string> =>
    (
        await h.dataSource.query(`SELECT "customFieldsApprovalstate" s FROM "order" WHERE id=$1`, [
            s.orderId,
        ])
    )[0].s;

beforeAll(openHarness);
afterAll(closeHarness);

beforeEach(async () => {
    bus.publish.mockClear();
    await truncateAll();
});

describe('approval result consumer on Postgres', () => {
    it('a redelivery of the same eventId has one effect', async () => {
        const s = await seed();
        const m = message(s);
        expect(await handle(m)).toBe('applied');
        expect(await handle({ ...m, offset: '2' })).toBe('duplicate');
        expect(await results()).toEqual([{ status: 'applied' }]);
        expect(await orderState(s)).toBe('APPROVED');
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('concurrent redelivery of one event has one effect', async () => {
        const s = await seed();
        const m = message(s);
        const outcomes = await Promise.all(
            Array.from({ length: 6 }, (_, i) => handle({ ...m, offset: String(i) })),
        );
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(await results()).toHaveLength(1);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('refuses a result for an older version once a newer request exists', async () => {
        const s = await seed();
        await addRequest(s, 2, 'accepted', randomUUID());
        expect(await handle(message(s))).toBe('stale');
        expect(await orderState(s)).toBe('AWAITING_APPROVAL');
        const [request] = await h.dataSource.query(
            `SELECT status FROM external_approval_request WHERE version = 1`,
        );
        expect(request.status).toBe('accepted');
        expect(await results()).toEqual([{ status: 'stale' }]);
    });

    it('two concurrent results for the same approval apply exactly one', async () => {
        const s = await seed();
        const outcomes = await Promise.all([
            handle(message(s, { payload: { outcome: 'approved' } })),
            handle(message(s, { payload: { outcome: 'rejected' } }, '2')),
        ]);
        expect(outcomes.filter(o => o === 'applied')).toHaveLength(1);
        expect(await results()).toHaveLength(2);
        expect(bus.publish).toHaveBeenCalledTimes(1);
    });

    it('stores an approval that is not ours as foreign and garbage as a rejected row', async () => {
        const s = await seed();
        await handle(message({ ...s, approvalId: 'unknown-id', key: 'unknown-key' }));
        await handle({ value: '{broken', key: null, partition: 1, offset: '9' });
        expect((await results()).map(r => r.status)).toEqual(['foreign', 'rejected']);
        expect(await orderState(s)).toBe('AWAITING_APPROVAL');
    });

    it('a result arriving before the sender recorded its answer wins and the sender write is a no-op', async () => {
        const s = await seed(1, 'sent');
        expect(await handle(message(s))).toBe('applied');
        const outbox = new SqlRequestOutbox(h.connection as never);
        const [claimed, plan] = senderAnswer(s);
        await outbox.record(ctx, claimed, plan);
        const [request] = await h.dataSource.query(
            `SELECT status, outcome, "approvalId" FROM external_approval_request`,
        );
        expect(request).toEqual({
            status: 'completed',
            outcome: 'approved',
            approvalId: s.approvalId,
        });
        expect(await orderState(s)).toBe('APPROVED');
    });

    it('the sender and the consumer racing never lose each other update', async () => {
        const s = await seed(1, 'sent');
        const outbox = new SqlRequestOutbox(h.connection as never);
        const [claimed, plan] = senderAnswer(s);
        await Promise.all([handle(message(s)), outbox.record(ctx, claimed, plan)]);
        const [request] = await h.dataSource.query(
            `SELECT status, outcome FROM external_approval_request`,
        );
        expect(request).toEqual({ status: 'completed', outcome: 'approved' });
        expect(await orderState(s)).toBe('APPROVED');
    });
});
