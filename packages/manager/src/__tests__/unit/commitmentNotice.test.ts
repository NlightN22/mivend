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

describe('commitment forecast notice', () => {
    it('words the forecast with the percent and the end date', () => {
        const out = localizeReservationNotice(
            item('contract-commitment-forecast', 'CC-0000012|55|Client One|2026-04-09'),
        );

        expect(out.title).not.toBe('Server title');
        expect(out.message).toContain('55%');
        expect(out.message).toContain('Client One');
        expect(out.message).not.toContain('2026-04-09|');
    });
});
