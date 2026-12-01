import { describe, expect, it, vi } from 'vitest';

import type { ApprovalState } from '../../approval-state';
import { bodyHash } from '../../canonical-json';
import { buildDiscountRequestBody } from '../../discount-request-body';
import type { DiscountLoad } from '../../discount-facts.service';
import { discountFacts } from '../fixtures/discount-facts';

let latest: Array<{
    bodyHash: string;
    status: string;
    outcome: string | null;
    withdrawn?: boolean;
}> = [];
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => latest,
}));

import { OrderDiscountGuardService } from '../../order-discount-guard.service';

const request = (facts = discountFacts): DiscountLoad => ({
    outcome: 'request',
    orderId: 7,
    orderUuid: facts.orderUuid,
    approvalState: 'APPROVED',
    approvalReason: null,
    facts,
});
const hashOf = (facts = discountFacts): string =>
    bodyHash(buildDiscountRequestBody(facts, 0, { sourceId: 'mivend' }));

function guard(load: DiscountLoad): OrderDiscountGuardService {
    return new OrderDiscountGuardService({} as never, { load: async () => load } as never, {
        instanceType: 'central',
    });
}
const ctx = {} as never;

describe('OrderDiscountGuardService', () => {
    it('does not block an order without a manual discount', async () => {
        expect(await guard({ outcome: 'none', reason: 'x' }).blocksSend(ctx, 7)).toBe(false);
    });

    it('blocks with no request, while open, rejected or withdrawn; passes when approved or not required', async () => {
        latest = [];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(true);
        for (const row of [
            { status: 'accepted', outcome: null },
            { status: 'completed', outcome: 'rejected' },
            { status: 'completed', outcome: 'returned' },
            { status: 'completed', outcome: 'cancelled' },
            { status: 'completed', outcome: 'approved', withdrawn: true },
        ]) {
            latest = [{ bodyHash: hashOf(), ...row }];
            expect(await guard(request()).blocksSend(ctx, 7)).toBe(true);
        }
        latest = [{ bodyHash: hashOf(), status: 'completed', outcome: 'approved' }];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(false);
        latest = [{ bodyHash: hashOf(), status: 'not-required', outcome: null }];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(false);
    });

    it('blocks again when a price or line changed after the approval (the approval is bound to the lines)', async () => {
        latest = [{ bodyHash: hashOf(), status: 'completed', outcome: 'approved' }];
        const edited = {
            ...discountFacts,
            lines: [{ ...discountFacts.lines[0], effective: 5_000 }, discountFacts.lines[1]],
        };
        expect(await guard(request(edited)).blocksSend(ctx, 7)).toBe(true);
        const fewer = { ...discountFacts, lines: [discountFacts.lines[1]] };
        expect(await guard(request(fewer)).blocksSend(ctx, 7)).toBe(true);
    });

    it('blocks a held order in every approval state', async () => {
        for (const state of [
            'APPROVED',
            'NOT_REQUIRED',
            'NEEDS_MANAGER_DECISION',
        ] as ApprovalState[]) {
            const hold: DiscountLoad = {
                outcome: 'decision',
                orderId: 7,
                approvalState: state,
                approvalReason: null,
                code: 'DISCOUNT_NO_MANAGER',
            };
            expect(await guard(hold).blocksSend(ctx, 7)).toBe(true);
        }
    });
});
