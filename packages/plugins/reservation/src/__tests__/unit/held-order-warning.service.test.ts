import { describe, expect, it, vi } from 'vitest';

import { HeldOrderWarningService } from '../../held-order-warning.service';
import { orderWaitTerms, type OrderWaitTerms, type WaitTermFacts } from '../../order-wait-terms';

const DAY = 86_400_000;

function termsAt(placedDaysAgo: number, over: Partial<WaitTermFacts> = {}): OrderWaitTerms {
    const now = new Date();
    return orderWaitTerms({
        now,
        orderState: 'PaymentAuthorized',
        reservationState: 'AWAITING_CONFIRMATION',
        approvalState: null,
        isExternal: false,
        erpOrderId: null,
        placedAt: new Date(now.getTime() - placedDaysAgo * DAY),
        route: 'manager-confirmation',
        placementReserveDays: null,
        defaultDays: 3,
        ceilingDays: 14,
        prepaid: false,
        settledPayment: false,
        activeReserves: [],
        failureReason: null,
        exportDataWaitDays: 7,
        warningDays: 1,
        softHoldUntil: null,
        termRequestSubmitted: false,
        endReminderDays: 3,
        prepaidReleaseAfterEndDays: 14,
        ...over,
    });
}

function build(
    placedDaysAgo: number,
    alreadySent = false,
    over: Partial<WaitTermFacts> = {},
    sent = true,
): { service: HeldOrderWarningService; send: ReturnType<typeof vi.fn> } {
    const send = vi.fn(async () => (sent ? {} : null));
    const query = async (sql: string): Promise<unknown[]> =>
        sql.includes('FROM "order"') ? [{ id: '7' }] : alreadySent ? [{ '?column?': 1 }] : [];
    const connection = {
        getRepository: (_c: unknown, entity: unknown) =>
            typeof entity === 'string'
                ? { query }
                : { findOne: async () => ({ id: 7, code: '100', customerId: 5 }) },
    };
    const service = new HeldOrderWarningService(
        connection as never,
        { create: async () => ({}) } as never,
        { termsOf: async () => termsAt(placedDaysAgo, over) } as never,
        { send } as never,
    );
    return { service, send };
}

describe('HeldOrderWarningService', () => {
    it('warns the customer once inside the last day before the cancel', async () => {
        const { service, send } = build(2.5);
        expect(await service.warnDue()).toBe(1);
        expect(send).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                recipientType: 'customer',
                recipientId: '5',
                sourceType: 'order-cancel-warning',
                sourceId: '100:cancel-warning',
                orderId: '7',
            }),
        );
    });

    it('stays quiet before the window, after the cancel time, when already sent, and when frozen', async () => {
        for (const run of [
            build(1),
            build(3.5),
            build(2.5, true),
            build(2.5, false, { approvalState: 'AWAITING_APPROVAL' }),
        ]) {
            expect(await run.service.warnDue()).toBe(0);
            expect(run.send).not.toHaveBeenCalled();
        }
    });

    it('counts nothing when the notification type is disabled and the sender stores no row', async () => {
        const { service, send } = build(2.5, false, {}, false);
        expect(await service.warnDue()).toBe(0);
        expect(send).toHaveBeenCalledTimes(1);
    });
});
