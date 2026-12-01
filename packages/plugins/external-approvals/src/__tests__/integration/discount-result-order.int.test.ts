import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { handleResultMessage } from '../../approval-result.service';
import type { ResultMessage } from '../../approval-result.service';
import { planOutcome } from '../../outcome-plan';
import type { ClaimedRequest } from '../../outcome-plan';
import { SqlRequestOutbox } from '../../request-outbox.store';
import { SqlResultStore } from '../../sql-result-store';
import { DISCOUNT_APPROVAL_TYPE } from '../../types';
import { approvalEvent } from '../fixtures/approval-event';
import { openOrderMirror } from '../fixtures/order-mirror-harness';
import type { OrderMirrorHarness } from '../fixtures/order-mirror-harness';

let h: OrderMirrorHarness;
let store: SqlResultStore;
const ctx = {} as RequestContext;
const bus = { publish: vi.fn(async () => undefined) };

interface Seed {
    orderId: number;
    orderUuid: string;
    approvalId: string;
    key: string;
}

async function seedSent(): Promise<Seed> {
    const { id, uuid } = await h.seedOrder();
    await h.dataSource.query(
        `UPDATE "order" SET "customFieldsApprovalstate" = 'AWAITING_APPROVAL' WHERE id = $1`,
        [id],
    );
    const s = { orderId: id, orderUuid: uuid, approvalId: randomUUID(), key: randomUUID() };
    await h.dataSource.query(
        `INSERT INTO external_approval_request (uuid, "orderId", "orderUuid", "approvalType", version, "idempotencyKey", status)
         VALUES ($1, $2, $3, $4, 1, $5, 'sent')`,
        [randomUUID(), id, uuid, DISCOUNT_APPROVAL_TYPE, s.key],
    );
    return s;
}

const autoResult = (s: Seed, outcome: string, reason: string): ResultMessage => ({
    value: JSON.stringify({
        ...approvalEvent({
            entityId: s.orderUuid,
            causationId: s.key,
            payload: {
                approvalId: s.approvalId,
                outcome: outcome as 'approved',
                decisions: [],
                reason,
            },
        }),
        auto: true,
    }),
    key: s.approvalId,
    partition: 0,
    offset: '1',
});

const httpAnswer = (s: Seed): [ClaimedRequest, ReturnType<typeof planOutcome>] => {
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
};

const requestRow = async (): Promise<{ status: string; outcome: string | null }> =>
    (await h.dataSource.query(`SELECT status, outcome FROM external_approval_request`))[0];

beforeAll(async () => {
    h = await openOrderMirror('external_approvals_discount_result');
    store = new SqlResultStore(h.connection, []);
});
afterAll(async () => h?.close());
beforeEach(async () => {
    bus.publish.mockClear();
    await h.reset();
});

describe.each([
    ['rejected', 'above-director-limit', 'NEEDS_MANAGER_DECISION', 'DISCOUNT_ABOVE_LIMIT'],
    ['approved', 'initiator-is-approver', 'APPROVED', null],
])(
    'auto result %s (%s) in either order against the HTTP answer',
    (outcome, reason, state, code) => {
        const handle = (m: ResultMessage): Promise<string> =>
            handleResultMessage(store, bus as never, ctx, m);

        it('the event first, then the HTTP answer: the answer is a no-op', async () => {
            const s = await seedSent();
            expect(await handle(autoResult(s, outcome, reason))).toBe('applied');
            const [claimed, plan] = httpAnswer(s);
            await new SqlRequestOutbox(h.connection).record(ctx, claimed, plan);
            expect(await requestRow()).toEqual({ status: 'completed', outcome });
            expect(await h.stateOf(s.orderId)).toEqual({ s: state, r: code });
        });

        it('the HTTP answer first, then the event: same final state, redelivery is a duplicate', async () => {
            const s = await seedSent();
            const [claimed, plan] = httpAnswer(s);
            await new SqlRequestOutbox(h.connection).record(ctx, claimed, plan);
            expect((await requestRow()).status).toBe('accepted');
            const event = autoResult(s, outcome, reason);
            expect(await handle(event)).toBe('applied');
            expect(await handle(event)).toBe('duplicate');
            expect(await requestRow()).toEqual({ status: 'completed', outcome });
            expect(await h.stateOf(s.orderId)).toEqual({ s: state, r: code });
            expect(bus.publish).toHaveBeenCalledTimes(1);
        });
    },
);
