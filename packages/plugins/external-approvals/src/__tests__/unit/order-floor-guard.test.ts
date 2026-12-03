import { describe, expect, it, vi } from 'vitest';

import type { ApprovalReasonCode } from 'shared';
import type { ApprovalState } from '../../approval-state';
import type { FloorLoad } from '../../floor-facts.service';
import { floorFacts } from '../fixtures/floor-facts';
import { bodyHash } from '../../canonical-json';
import { buildFloorRequestBody } from '../../floor-request-body';

let latest: Array<{ bodyHash: string; status: string; outcome: string | null }> = [];
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => latest,
}));

import { OrderFloorGuardService } from '../../order-floor-guard.service';

const request = (approvalReason: string | null = null): FloorLoad => ({
    outcome: 'request',
    orderId: 7,
    orderUuid: floorFacts.orderUuid,
    approvalState: 'APPROVED',
    approvalReason,
    facts: floorFacts,
});
const currentHash = bodyHash(buildFloorRequestBody(floorFacts, 0, { sourceId: 'mivend' }));

function guard(load: FloorLoad): OrderFloorGuardService {
    return new OrderFloorGuardService({} as never, { load: async () => load } as never, {
        instanceType: 'central',
    });
}
const ctx = {} as never;

describe('OrderFloorGuardService', () => {
    it('does not block an order that needs no floor approval', async () => {
        const none: FloorLoad = { outcome: 'none', reason: 'x' };
        expect(await guard(none).blocksSend(ctx, 7)).toBe(false);
    });

    it('blocks an order below the floor that has no request yet', async () => {
        latest = [];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(true);
    });

    it('blocks while the request is open or rejected, passes once approved', async () => {
        latest = [{ bodyHash: currentHash, status: 'accepted', outcome: null }];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(true);
        latest = [{ bodyHash: currentHash, status: 'accepted', outcome: 'rejected' }];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(true);
        latest = [{ bodyHash: currentHash, status: 'accepted', outcome: 'approved' }];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(false);
    });

    it('still settles on a stored hash of a body without turnover links', async () => {
        const withUrl = { sourceId: 'mivend', managerPublicUrl: 'https://manager.example.com' };
        const { turnoverClientUrl, ...legacy } = buildFloorRequestBody(floorFacts, 0, withUrl);
        expect(turnoverClientUrl).toBeDefined();
        const stored = bodyHash(legacy);
        latest = [{ bodyHash: stored, status: 'accepted', outcome: 'approved' }];
        const g = new OrderFloorGuardService(
            {} as never,
            { load: async () => request() } as never,
            {
                instanceType: 'central',
                ...withUrl,
            },
        );
        expect(await g.blocksSend(ctx, 7)).toBe(false);
    });

    it('blocks again when the price changed after the approval', async () => {
        latest = [{ bodyHash: 'older-body', status: 'accepted', outcome: 'approved' }];
        expect(await guard(request()).blocksSend(ctx, 7)).toBe(true);
    });

    it('blocks a held order in every approval state', async () => {
        const hold = (approvalState: ApprovalState, code: ApprovalReasonCode): FloorLoad => ({
            outcome: 'decision',
            orderId: 7,
            approvalState,
            approvalReason: null,
            code,
        });
        for (const state of ['APPROVED', 'NOT_REQUIRED', 'NEEDS_MANAGER_DECISION'] as const) {
            expect(await guard(hold(state, 'FLOOR_NO_MANAGER')).blocksSend(ctx, 7)).toBe(true);
        }
    });
});
