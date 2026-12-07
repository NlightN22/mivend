import { describe, expect, it, Mock, vi } from 'vitest';
import type { CancelOutcome } from '@mivend/plugin-reservation';

import {
    PointConfirmationExpiryService,
    describeRefusal,
    expiryActionFor,
} from '../../order-checks/point-confirmation-expiry.service';

describe('expiryActionFor', () => {
    it.each<[CancelOutcome, string]>([
        [{ kind: 'cancelled', eventSent: false }, 'done'],
        [{ kind: 'already-cancelled' }, 'done'],
        [{ kind: 'cancel-requested' }, 'done'],
        [{ kind: 'not-cancellable', reason: 'paid' }, 'notify'],
        [{ kind: 'not-cancellable', reason: 'in-progress' }, 'notify'],
        [{ kind: 'left-to-erp' }, 'notify'],
        [{ kind: 'reserve-not-due' }, 'done'],
    ])('%j -> %s', (outcome, action) => {
        expect(expiryActionFor(outcome)).toBe(action);
    });
});

describe('describeRefusal', () => {
    it.each<[CancelOutcome, string]>([
        [{ kind: 'not-cancellable', reason: 'paid' }, 'settled payment'],
        [{ kind: 'not-cancellable', reason: 'in-progress' }, 'being processed'],
        [{ kind: 'not-cancellable', reason: 'shipped' }, 'shipped'],
        [{ kind: 'not-cancellable', reason: 'registration-rejected' }, 'rejected'],
        [{ kind: 'left-to-erp' }, 'left to it'],
    ])('%j is plain English', (outcome, fragment) => {
        const text = describeRefusal(outcome);
        expect(text).toContain(fragment);
        expect(text).not.toMatch(/left-to-erp|not-cancellable/);
    });
});

describe('PointConfirmationExpiryService.expireDue', () => {
    interface BuildResult {
        service: PointConfirmationExpiryService;
        notifications: { send: Mock };
        orderChecks: { run: Mock; recordFailure: Mock };
        query: Mock<(sql: string) => Promise<{ id: string; code: string }[]>>;
    }

    const build = (cancel: ReturnType<typeof vi.fn>, stale: string[] = []): BuildResult => {
        const due = [
            { id: '1', code: 'A' },
            { id: '2', code: 'B' },
            { id: '3', code: 'C' },
        ];
        const query = vi.fn(async (sql: string) =>
            sql.includes('SELECT DISTINCT') ? due : stale.map(id => ({ id, code: '' })),
        );
        const connection = {
            getRepository: () => ({ query }),
            withTransaction: vi.fn((ctx: unknown, work: (c: unknown) => unknown) => work(ctx)),
        };
        const notifications = { send: vi.fn().mockResolvedValue({}) };
        const orderChecks = { run: vi.fn().mockResolvedValue({}), recordFailure: vi.fn() };
        const service = new PointConfirmationExpiryService(
            connection as never,
            { create: vi.fn().mockResolvedValue({}) } as never,
            { cancel } as never,
            notifications as never,
            { defaultReservationDays: () => 3 } as never,
            orderChecks as never,
        );
        return { service, notifications, orderChecks, query };
    };

    it('passes the default days, cancels with the distinct reason and notifies only for refusals', async () => {
        const cancel = vi
            .fn()
            .mockResolvedValueOnce({ kind: 'cancelled', eventSent: false })
            .mockResolvedValueOnce({ kind: 'not-cancellable', reason: 'paid' })
            .mockResolvedValueOnce({ kind: 'already-cancelled' });
        const { service, notifications, query } = build(cancel);

        expect(await service.expireDue()).toBe(3);

        expect((query.mock.calls[0] as unknown[])[1]).toEqual([3, expect.any(Date)]);
        expect(cancel.mock.calls.map(c => c[2])).toEqual(
            Array(3).fill('point-confirmation-expired'),
        );
        expect(notifications.send).toHaveBeenCalledTimes(1);
        expect(notifications.send.mock.calls[0][1]).toMatchObject({
            sourceType: 'point-confirmation-expired',
            sourceId: '2',
            message: expect.stringContaining('settled payment'),
        });
    });

    it('recomputes a stale stored finding at the send stage before reading the due orders', async () => {
        const cancel = vi.fn().mockResolvedValue({ kind: 'cancelled', eventSent: false });
        const { service, orderChecks, query } = build(cancel, ['5', '6']);
        orderChecks.run.mockRejectedValueOnce(new Error('no subject'));

        await service.expireDue();

        expect(orderChecks.run.mock.calls.map(c => c.slice(1))).toEqual([
            ['5', 'pre-send-to-erp'],
            ['6', 'pre-send-to-erp'],
        ]);
        expect(orderChecks.recordFailure).toHaveBeenCalledTimes(1);
        expect(query.mock.calls[0][0]).toContain('r.stale = true');
        expect(query.mock.calls[1][0]).toContain('r.stale = false');
    });

    it('a not-due outcome is neither a notification nor an error', async () => {
        const cancel = vi.fn().mockResolvedValue({ kind: 'reserve-not-due' });
        const { service, notifications } = build(cancel);

        expect(await service.expireDue()).toBe(3);
        expect(notifications.send).not.toHaveBeenCalled();
    });

    it('one failing order does not starve the others and the sweep still fails', async () => {
        const cancel = vi
            .fn()
            .mockRejectedValueOnce(new Error('boom'))
            .mockResolvedValue({ kind: 'cancelled', eventSent: false });
        const { service } = build(cancel);

        await expect(service.expireDue()).rejects.toThrow('boom');
        expect(cancel).toHaveBeenCalledTimes(3);
    });
});
