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
