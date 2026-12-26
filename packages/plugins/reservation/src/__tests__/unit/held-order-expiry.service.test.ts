import { describe, expect, it, vi } from 'vitest';

import { HeldOrderExpiryService } from '../../held-order-expiry.service';

const row = (id: string): { id: string; placedAt: string } => ({
    id,
    placedAt: '2026-01-01 00:00:00',
});

const build = (cancel: ReturnType<typeof vi.fn>, ids: string[]): HeldOrderExpiryService =>
    new HeldOrderExpiryService(
        { getRepository: () => ({ query: async () => ids.map(row) }) } as never,
        { create: async () => ({}) } as never,
        { cancel } as never,
        {
            termsOfId: async () => ({
                terms: [],
                autoCancelAt: new Date(0),
                autoCancelReason: 'held-order-expired',
            }),
        } as never,
    );

describe('HeldOrderExpiryService.expireDue', () => {
    it('cancels with its own reason, never asks the ERP, and counts only cancelled orders', async () => {
        const cancel = vi
            .fn()
            .mockResolvedValueOnce({ kind: 'cancelled', eventSent: false })
            .mockResolvedValueOnce({ kind: 'not-cancellable', reason: 'paid' })
            .mockResolvedValueOnce({ kind: 'reserve-not-due' });

        expect(await build(cancel, ['1', '2', '3']).expireDue()).toEqual({
            cancelled: 1,
            refused: 1,
        });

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

        expect(await build(cancel, []).expireDue()).toEqual({ cancelled: 0, refused: 0 });

        expect(cancel).not.toHaveBeenCalled();
    });

    it('200 refused orders at the head do not stop a later due order from being cancelled', async () => {
        const refused = Array.from({ length: 200 }, (_, i) => `r${i}`);
        const pages = [refused.map(row), [row('late')], []];
        const params: unknown[][] = [];
        const connection = {
            getRepository: () => ({
                query: async (_sql: string, p: unknown[]) => {
                    params.push(p);
                    return pages.shift() ?? [];
                },
            }),
        };
        const cancel = vi.fn(async (_c: unknown, id: string) =>
            id === 'late'
                ? { kind: 'cancelled', eventSent: false }
                : { kind: 'not-cancellable', reason: 'paid' },
        );
        const service = new HeldOrderExpiryService(
            connection as never,
            { create: async () => ({}) } as never,
            { cancel } as never,
            {
                termsOfId: async () => ({
                    terms: [],
                    autoCancelAt: new Date(0),
                    autoCancelReason: 'held-order-expired',
                }),
            } as never,
        );

        expect(await service.expireDue()).toEqual({ cancelled: 1, refused: 200 });

        expect(params[1]).toEqual([1, expect.any(Date), '2026-01-01 00:00:00', 'r199']);
    });
});
