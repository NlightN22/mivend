import { describe, expect, it } from 'vitest';
import type { NotificationItem } from '@mivend/ui-kit';

import { localizeReservationDigest } from '../../utils/reservationDigest';

const item = (sourceType: string, message: string): NotificationItem =>
    ({ sourceType, title: 'Server title', message }) as NotificationItem;

describe('localizeReservationDigest', () => {
    it('words every order line and the cut tail', () => {
        const out = localizeReservationDigest(
            item('reservation-ending-digest', '1001 2026-12-08\n1002 2026-12-09\n+3'),
        );

        expect(out.title).not.toBe('Server title');
        expect(out.message).toContain('1001');
        expect(out.message).toContain('1002');
        expect(out.message).toContain('3');
        expect(out.message).not.toContain('2026-12-08');
    });

    it('leaves other notifications as they are', () => {
        const other = item('order-cancellation', 'Order 1');

        expect(localizeReservationDigest(other)).toBe(other);
    });
});

describe('localizeReservationDigest staff notices', () => {
    it('words a refused reserve and keeps the server detail lines', () => {
        const out = localizeReservationDigest(
            item('reservation-refused', '1001 INSUFFICIENT_STOCK\nSKU A: need 5, have 2'),
        );

        expect(out.title).toBe('The order could not be reserved');
        expect(out.message).toBe('Order 1001: Not enough stock. SKU A: need 5, have 2');
    });

    it('words a point-confirmation expiry by its refusal code and falls back for an unknown one', () => {
        const known = localizeReservationDigest(item('point-confirmation-expired', '1001 paid'));
        const unknown = localizeReservationDigest(item('point-confirmation-expired', '1001 weird'));

        expect(known.message).toContain('Order 1001');
        expect(known.message).toContain('settled payment');
        expect(unknown.message).toContain('the cancel flow refused it');
    });
});
