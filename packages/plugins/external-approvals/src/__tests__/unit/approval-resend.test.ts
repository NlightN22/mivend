import { beforeEach, describe, expect, it, vi } from 'vitest';

let failedRow: { prepayment: boolean | null } | undefined;
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQueryBounded: async () => (failedRow ? [failedRow] : []),
}));
vi.mock('@mivend/plugin-erp-order', async importOriginal => ({
    ...(await importOriginal<object>()),
    OrderVisibilityService: class {},
}));

import { ApprovalResendService } from '../../resend/approval-resend.service';

const ctx = {} as never;
let order: { id: number; state: string } | null;
const ensureRequested = vi.fn(async () => 'created');
const createHistoryEntryForOrder = vi.fn();

function service(): ApprovalResendService {
    const qb = { alias: 'o', andWhere: () => qb, getOne: async () => order };
    return new ApprovalResendService(
        {} as never,
        { buildVisibleOrdersQuery: async () => qb } as never,
        { ensureRequested } as never,
        { createHistoryEntryForOrder } as never,
    );
}

describe('ApprovalResendService', () => {
    beforeEach(() => {
        failedRow = { prepayment: false };
        order = { id: 7, state: 'ArrangingPayment' };
        ensureRequested.mockResolvedValue('created');
        vi.clearAllMocks();
    });

    it('resends a failed request as the next version and journals it', async () => {
        await expect(service().resend(ctx, 7)).resolves.toBe(true);
        expect(ensureRequested).toHaveBeenCalledWith(ctx, 7, new Set(), false);
        expect(createHistoryEntryForOrder).toHaveBeenCalledTimes(1);
    });

    it('keeps the explicit prepayment flag of a failed prepayment credit request', async () => {
        failedRow = { prepayment: true };
        await service().resend(ctx, 7);
        expect(ensureRequested).toHaveBeenCalledWith(ctx, 7, new Set(), true);
    });

    it('does nothing without a failed request or when one is already queued', async () => {
        failedRow = undefined;
        await expect(service().resend(ctx, 7)).resolves.toBe(false);
        failedRow = { prepayment: false };
        ensureRequested.mockResolvedValueOnce('unchanged');
        await expect(service().resend(ctx, 7)).resolves.toBe(false);
        expect(createHistoryEntryForOrder).not.toHaveBeenCalled();
    });

    it('refuses a cancelled or invisible order', async () => {
        order = { id: 7, state: 'Cancelled' };
        await expect(service().resend(ctx, 7)).rejects.toThrow('cancelled');
        order = null;
        await expect(service().resend(ctx, 7)).rejects.toThrow('not found');
    });
});
