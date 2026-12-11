import { describe, expect, it } from 'vitest';
import type { NotificationItem } from '@mivend/ui-kit';

import { localizeReservationNotice } from '../../utils/reservationNotice';

const item = (sourceType: string, message: string): NotificationItem =>
    ({ sourceType, title: 'Server title', message }) as NotificationItem;

describe('commitment notices', () => {
    it('words a shortfall with the commitment, the percent and the counterparty', () => {
        const out = localizeReservationNotice(
            item('contract-commitment-shortfall', 'CC-0000012|43|Client One'),
        );

        expect(out.title).not.toBe('Server title');
        expect(out.message).toContain('CC-0000012');
        expect(out.message).toContain('43%');
        expect(out.message).toContain('Client One');
    });

    it('words the decision notice differently from the reminder', () => {
        const reminder = localizeReservationNotice(item('contract-commitment-shortfall', 'a|1|b'));
        const decision = localizeReservationNotice(
            item('contract-commitment-unreachable', 'a|1|b'),
        );

        expect(decision.title).not.toBe(reminder.title);
    });
});
