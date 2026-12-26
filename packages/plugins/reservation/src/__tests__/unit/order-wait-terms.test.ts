import { describe, expect, it } from 'vitest';

import { orderWaitTerms, type WaitTermFacts } from '../../order-wait-terms';

const DAY = 86_400_000;
const now = new Date('2026-12-28T10:00:00Z');
const at = (days: number): Date => new Date(now.getTime() + days * DAY);

function facts(over: Partial<WaitTermFacts> = {}): WaitTermFacts {
    return {
        now,
        orderState: 'PaymentAuthorized',
        reservationState: 'AWAITING_CONFIRMATION',
        approvalState: null,
        isExternal: false,
        erpOrderId: null,
        placedAt: at(-1),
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
    };
}

describe('orderWaitTerms', () => {
    it('a queued order waits the default days from placement and is then cancelled', () => {
        const result = orderWaitTerms(facts());
        expect(result.autoCancelAt).toEqual(at(2));
        expect(result.autoCancelReason).toBe('held-order-expired');
        expect(result.terms[0]).toMatchObject({
            kind: 'confirmation-wait',
            days: 3,
            source: 'plugin-default',
        });
    });

    it.each([
        ['an open approval', { approvalState: 'AWAITING_APPROVAL' }],
        ['a submitted term request', { termRequestSubmitted: true }],
        [
            'a live soft hold while the manager decides',
            { approvalState: 'NEEDS_MANAGER_DECISION', softHoldUntil: at(1) },
        ],
    ])('%s freezes the automatic cancel but keeps the term visible', (_n, over) => {
        const result = orderWaitTerms(facts(over));
        expect(result.autoCancelAt).toBeNull();
        expect(result.terms.some(t => t.kind === 'confirmation-wait')).toBe(true);
    });

    it.each([
        ['a settled payment', { settledPayment: true }],
        ['an ERP id', { erpOrderId: 'e1' }],
        ['an external order', { isExternal: true }],
        ['a cancelled order', { orderState: 'Cancelled' }],
    ])('%s means no automatic cancel of a queued order', (_n, over) => {
        expect(orderWaitTerms(facts(over)).autoCancelAt).toBeNull();
    });

    it('an automatic reserve shows its source, ceiling, reminder and ends in a cancel', () => {
        const rows = [{ creationMethod: 'auto-trust-rule', reservedAt: at(-1), expiresAt: at(2) }];
        const result = orderWaitTerms(
            facts({ route: 'erp-now', placementReserveDays: 3, activeReserves: rows }),
        );
        const reserve = result.terms.find(t => t.kind === 'reserve');
        expect(reserve).toMatchObject({
            days: 3,
            source: 'branch-prepayment-days',
            limitDays: 14,
        });
        expect(result.terms.find(t => t.kind === 'end-reminder')?.endsAt).toEqual(at(-1));
        expect(result.autoCancelAt).toEqual(at(2));
        expect(result.autoCancelReason).toBe('reserve-expired');
    });

    it('a prepaid reserve is never cancelled and has the release valve', () => {
        const rows = [{ creationMethod: 'auto-prepaid', reservedAt: at(-1), expiresAt: at(29) }];
        const result = orderWaitTerms(
            facts({ prepaid: true, settledPayment: true, activeReserves: rows, ceilingDays: 180 }),
        );
        expect(result.autoCancelAt).toBeNull();
        expect(result.terms.find(t => t.kind === 'prepaid-release')?.endsAt).toEqual(at(43));
        expect(result.terms.find(t => t.kind === 'reserve')?.source).toBe('settled-payment');
    });

    it('a manual term has no ceiling and says it was typed', () => {
        const rows = [{ creationMethod: 'manual', reservedAt: at(-1), expiresAt: at(9) }];
        const reserve = orderWaitTerms(facts({ activeReserves: rows })).terms.find(
            t => t.kind === 'reserve',
        );
        expect(reserve).toMatchObject({ source: 'typed-by-manager', limitDays: null });
    });

    it('an ERP-owned order with a reserve is left to the ERP', () => {
        const rows = [{ creationMethod: 'auto-trust-rule', reservedAt: at(-1), expiresAt: at(2) }];
        expect(
            orderWaitTerms(facts({ erpOrderId: 'e1', activeReserves: rows })).autoCancelAt,
        ).toBeNull();
    });
    it.each([
        ['FAILED', { reservationState: 'FAILED' }],
        ['RELEASED', { reservationState: 'RELEASED' }],
    ])('a %s order waits like a queued one', (_n, over) => {
        expect(orderWaitTerms(facts(over)).autoCancelAt).toEqual(at(2));
    });

    it('an export data failure waits longer than the default', () => {
        const result = orderWaitTerms(
            facts({ reservationState: 'FAILED', failureReason: 'ERP_EXPORT_DATA_MISSING' }),
        );
        expect(result.autoCancelAt).toEqual(at(6));
        expect(result.terms[0]).toMatchObject({ days: 7, source: 'export-data-wait' });
    });

    it('an erp-now order that lost its reserve waits its route days', () => {
        const result = orderWaitTerms(
            facts({ reservationState: 'RELEASED', route: 'erp-now', placementReserveDays: 5 }),
        );
        expect(result.autoCancelAt).toEqual(at(4));
        expect(result.terms[0]).toMatchObject({ days: 5, source: 'branch-prepayment-days' });
    });

    it('a never-paid card order waits the default days', () => {
        const result = orderWaitTerms(
            facts({ route: 'after-payment', reservationState: 'AWAITING_CONFIRMATION' }),
        );
        expect(result.autoCancelAt).toEqual(at(2));
    });

    it('warns the customer a day before the cancel', () => {
        const warning = orderWaitTerms(facts()).terms.find(t => t.kind === 'cancel-warning');
        expect(warning?.endsAt).toEqual(at(1));
    });

    it('a frozen order has no cancel and no warning', () => {
        const result = orderWaitTerms(facts({ approvalState: 'AWAITING_APPROVAL' }));
        expect(result.terms.some(t => t.kind === 'cancel-warning')).toBe(false);
    });
});
