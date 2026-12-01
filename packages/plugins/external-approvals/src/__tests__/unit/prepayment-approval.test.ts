import { beforeEach, describe, expect, it, vi } from 'vitest';

let existing: { outcome: string | null } | undefined;
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: async () => (existing ? [existing] : []),
}));
vi.mock('@mivend/plugin-erp-order', () => ({ OrderVisibilityService: class {} }));

import { PrepaymentApprovalService } from '../../prepayment/prepayment-approval.service';

const ctx = {} as never;
const required = { required: true, facts: { reason: 'prepayment' } };
let order: { id: number; state: string } | null;
let loaded: object;
const ensureRequested = vi.fn(async () => 'created');
const createHistoryEntryForOrder = vi.fn();
const load = vi.fn(async () => loaded);

function service(): PrepaymentApprovalService {
    const qb = { alias: 'o', andWhere: () => qb, getOne: async () => order };
    return new PrepaymentApprovalService(
        {} as never,
        { buildVisibleOrdersQuery: async () => qb } as never,
        { load } as never,
        { ensureRequested } as never,
        { createHistoryEntryForOrder } as never,
    );
}

describe('PrepaymentApprovalService', () => {
    beforeEach(() => {
        existing = undefined;
        order = { id: 7, state: 'ArrangingPayment' };
        loaded = required;
        vi.clearAllMocks();
    });

    it('requests explicitly, journals the staff action', async () => {
        await expect(service().request(ctx, 7)).resolves.toMatchObject({ canRequest: false });
        expect(ensureRequested).toHaveBeenCalledWith(ctx, 7, new Set(), true);
        expect(createHistoryEntryForOrder).toHaveBeenCalledTimes(1);
    });

    it('is idempotent: an active request is returned without a second one', async () => {
        existing = { outcome: null };
        expect(await service().request(ctx, 7)).toEqual({ canRequest: false, state: 'waiting' });
        existing = { outcome: 'approved' };
        expect((await service().request(ctx, 7)).state).toBe('approved');
        existing = { outcome: 'returned' };
        expect((await service().request(ctx, 7)).state).toBe('rejected');
        expect(ensureRequested).not.toHaveBeenCalled();
    });

    it.each([
        ['a foreign or missing order', null, required, 'Order not found'],
        ['a cancelled order', { id: 7, state: 'Cancelled' }, required, 'cancelled'],
        ['a paid or card order', { id: 7, state: 'X' }, { required: false }, 'not an unpaid'],
        [
            'an over-limit order',
            { id: 7, state: 'X' },
            { required: true, facts: {} },
            'not an unpaid',
        ],
        [
            'a customer without a manager',
            { id: 7, state: 'X' },
            { required: false, managerDecision: { code: 'CREDIT_NO_MANAGER' } },
            'no assigned manager',
        ],
    ])('rejects %s', async (_n, o, l, message) => {
        order = o;
        loaded = l;
        await expect(service().request(ctx, 7)).rejects.toThrow(message);
        expect(ensureRequested).not.toHaveBeenCalled();
    });

    it('offers the request only for an unrequested unpaid prepayment order', async () => {
        expect(await service().view(ctx, 7)).toEqual({ canRequest: true, state: null });
        loaded = { required: false };
        expect((await service().view(ctx, 7)).canRequest).toBe(false);
        loaded = required;
        existing = { outcome: null };
        expect(await service().view(ctx, 7)).toEqual({ canRequest: false, state: 'waiting' });
        existing = undefined;
        order = { id: 7, state: 'Cancelled' };
        expect((await service().view(ctx, 7)).canRequest).toBe(false);
    });
});
