import { describe, expect, it, vi } from 'vitest';

import { HeldOrderExpiryService } from '../../held-order-expiry.service';

const build = (cancel: ReturnType<typeof vi.fn>, ids: string[]): HeldOrderExpiryService =>
    new HeldOrderExpiryService(
        { getRepository: () => ({ query: async () => ids.map(id => ({ id })) }) } as never,
        { create: async () => ({}) } as never,
        { cancel } as never,
        { defaultReservationDays: () => 3 } as never,
    );

describe('HeldOrderExpiryService.expireDue', () => {
    it('cancels with its own reason, never asks the ERP, and counts only cancelled orders', async () => {
        const cancel = vi
            .fn()
            .mockResolvedValueOnce({ kind: 'cancelled', eventSent: false })
            .mockResolvedValueOnce({ kind: 'not-cancellable', reason: 'paid' })
            .mockResolvedValueOnce({ kind: 'reserve-not-due' });

        expect(await build(cancel, ['1', '2', '3']).expireDue()).toBe(1);

        expect(cancel).toHaveBeenCalledWith(
            expect.anything(),
            '1',
            'held-order-expired',
            expect.objectContaining({ requestRegistered: false }),
        );
    });

    it('one failing order does not starve the others, and the sweep still fails', async () => {
        const cancel = vi
            .fn()
            .mockRejectedValueOnce(new Error('boom'))
            .mockResolvedValueOnce({ kind: 'cancelled', eventSent: false });

        await expect(build(cancel, ['1', '2']).expireDue()).rejects.toThrow('boom');

        expect(cancel).toHaveBeenCalledTimes(2);
    });

    it('does nothing when nothing is due', async () => {
        const cancel = vi.fn();

        expect(await build(cancel, []).expireDue()).toBe(0);

        expect(cancel).not.toHaveBeenCalled();
    });
});
