import { orderWaitTerms, type OrderWaitTerms, type WaitTermFacts } from '../../order-wait-terms';

// The sweep SQL is under test; the term is orderWaitTerms over the order's placement date and the default of 3 days.
export function termsStub(placedAtOf: (orderId: string) => Promise<Date | null>): {
    termsOfId: (ctx: unknown, id: string) => Promise<OrderWaitTerms>;
} {
    return {
        termsOfId: async (_ctx, id) => {
            const facts: WaitTermFacts = {
                now: new Date(),
                orderState: 'ArrangingPayment',
                reservationState: 'AWAITING_CONFIRMATION',
                approvalState: null,
                isExternal: false,
                erpOrderId: null,
                placedAt: await placedAtOf(id),
                route: null,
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
            };
            return orderWaitTerms(facts);
        },
    };
}
