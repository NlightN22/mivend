import { RESERVATION_NOTIFICATION_TYPES } from '../notification-types';
import type { ReservationReminderKind } from './reservation-reminder.types';

export const DIGEST_LINE_CEILING = 100;

export const DIGESTS: Record<
    ReservationReminderKind,
    { sourceType: string; kind: 'warning' | 'error'; title: string }
> = {
    ending: {
        sourceType: RESERVATION_NOTIFICATION_TYPES.endingDigest,
        kind: 'warning',
        title: 'Reservations ending soon',
    },
    overdue: {
        sourceType: RESERVATION_NOTIFICATION_TYPES.overdueDigest,
        kind: 'warning',
        title: 'Reservations past their end are still held',
    },
    'prepaid-released': {
        sourceType: RESERVATION_NOTIFICATION_TYPES.prepaidReleaseDigest,
        kind: 'error',
        title: 'Prepaid reservations released: reserve again or refund',
    },
};

// Language-neutral lines `<order number> <end day>`, then `+N` when cut; the portal words them in ru/en.
export function digestMessage(lines: Array<{ orderCode: string; day: string }>): string {
    const unique = [...new Set(lines.map(line => `${line.orderCode} ${line.day}`))];
    const shown = unique.slice(0, DIGEST_LINE_CEILING);
    if (unique.length > shown.length) shown.push(`+${unique.length - shown.length}`);
    return shown.join('\n');
}
