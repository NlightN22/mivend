import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { DiscountApprovalKind } from '../../discount-approval-kind';
import type { DiscountFacts } from '../../discount-facts';
import type { DiscountLoad } from '../../discount-facts.service';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';
import { OrderDiscountGuardService } from '../../order-discount-guard.service';
import { RequestSweepService } from '../../request-sweep.service';
import { DISCOUNT_APPROVAL_TYPE } from '../../types';
import { discountFacts } from '../fixtures/discount-facts';
import { openOrderMirror } from '../fixtures/order-mirror-harness';
import type { OrderMirrorHarness } from '../fixtures/order-mirror-harness';

let h: OrderMirrorHarness;
let seq = 0;
const ctx = {} as RequestContext;
const options = { instanceType: 'central' as const };
let effective = 6_667;

const factsFor = (uuid: string): DiscountFacts => ({
    ...discountFacts,
    orderUuid: uuid,
    lines: [{ ...discountFacts.lines[0], effective }],
});

// Facts come from the order row only; the Work limit decision is never made locally.
function kind(): DiscountApprovalKind {
    const factsService = {
        load: async (_c: unknown, orderId: number): Promise<DiscountLoad> => {
            const [o] = await h.dataSource.query(
                `SELECT "customFieldsUuid" u, "customFieldsApprovalstate" s FROM "order" WHERE id=$1`,
                [orderId],
            );
            return {
                outcome: 'request',
                orderId,
                orderUuid: o.u,
                approvalState: o.s,
                approvalReason: null,
                facts: factsFor(o.u),
            };
        },
    };
    return new DiscountApprovalKind(h.connection, factsService as never);
}

function requests(k: DiscountApprovalKind): ExternalApprovalRequestService {
    const numbering = { next: async () => String(++seq).padStart(7, '0') };
    return new ExternalApprovalRequestService(h.connection, [k], numbering as never, options, {
        softReserveOrder: async () => 0,
    } as never);
}

function guard(k: DiscountApprovalKind): OrderDiscountGuardService {
    const facts = { load: (c: RequestContext, id: number) => k['factsService'].load(c, id) };
    return new OrderDiscountGuardService(h.connection, facts as never, options);
}

const answer = (uuid: string, status: string, outcome: string | null): Promise<unknown> =>
    h.dataSource.query(
        `UPDATE external_approval_request SET status = $2, outcome = $3 WHERE "orderUuid" = $1 AND version = (SELECT max(version) FROM external_approval_request WHERE "orderUuid" = $1)`,
        [uuid, status, outcome],
    );

const versionsOf = (uuid: string): Promise<Array<{ approvalType: string; version: number }>> =>
    h.dataSource.query(
        `SELECT "approvalType", version FROM external_approval_request WHERE "orderUuid"=$1 ORDER BY version`,
        [uuid],
    );

beforeAll(async () => {
    h = await openOrderMirror('external_approvals_discount');
});
afterAll(async () => h?.close());
beforeEach(async () => {
    effective = 6_667;
    await h.reset();
});

describe('discount request flow', () => {
    it('the sweep queues one request for an old order with a manual price and skips the others', async () => {
        const manual = await h.seedOrder();
        const plain = await h.seedOrder(false);
        const fromErp = await h.seedOrder();
        await h.dataSource.query(
            `UPDATE "order" SET "customFieldsErporderid" = 'erp-1' WHERE id = $1`,
            [fromErp.id],
        );
        const k = kind();
        const sweep = new RequestSweepService([k], requests(k), {
            create: async () => ctx,
        } as never);
        expect(await sweep.sweep()).toBe(1);
        expect(await sweep.sweep()).toBe(0);
        const orderIds = (
            await h.dataSource.query(`SELECT "orderId" FROM external_approval_request`)
        ).map((r: { orderId: number }) => r.orderId);
        expect(orderIds).toEqual([manual.id]);
        expect(orderIds).not.toContain(plain.id);
        expect((await h.stateOf(manual.id)).s).toBe('AWAITING_APPROVAL');
    });

    it('concurrent request creation gives one row and one state change', async () => {
        const { id, uuid } = await h.seedOrder();
        const service = requests(kind());
        await Promise.all(Array.from({ length: 6 }, () => service.ensureRequested(ctx, id)));
        expect(await versionsOf(uuid)).toEqual([
            { approvalType: DISCOUNT_APPROVAL_TYPE, version: 1 },
        ]);
    });

    it('holds the send until approved, keeps it held when rejected, returned or cancelled', async () => {
        const { id, uuid } = await h.seedOrder();
        const k = kind();
        const g = guard(k);
        expect(await g.blocksSend(ctx, id)).toBe(true);
        await requests(k).ensureRequested(ctx, id);
        expect(await g.blocksSend(ctx, id)).toBe(true);
        for (const outcome of ['rejected', 'returned', 'cancelled']) {
            await answer(uuid, 'completed', outcome);
            expect(await g.blocksSend(ctx, id)).toBe(true);
        }
        await answer(uuid, 'completed', 'approved');
        expect(await g.blocksSend(ctx, id)).toBe(false);
    });

    it('a request answered not-required releases the send with no event', async () => {
        const { id, uuid } = await h.seedOrder();
        const k = kind();
        await requests(k).ensureRequested(ctx, id);
        await answer(uuid, 'not-required', null);
        expect(await guard(k).blocksSend(ctx, id)).toBe(false);
    });

    it('an edit that changes the prices makes version 2 and the old approval no longer releases the send', async () => {
        const { id, uuid } = await h.seedOrder();
        const k = kind();
        await requests(k).ensureRequested(ctx, id);
        await answer(uuid, 'completed', 'approved');
        expect(await guard(k).blocksSend(ctx, id)).toBe(false);
        effective = 5_000;
        expect(await guard(k).blocksSend(ctx, id)).toBe(true);
        await requests(k).ensureRequested(ctx, id);
        expect((await versionsOf(uuid)).map(r => r.version)).toEqual([1, 2]);
        expect(await guard(k).blocksSend(ctx, id)).toBe(true);
        await answer(uuid, 'completed', 'approved');
        expect(await guard(k).blocksSend(ctx, id)).toBe(false);
    });
});
