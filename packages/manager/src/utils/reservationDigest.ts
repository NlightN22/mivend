import type { NotificationItem } from '@mivend/ui-kit';

import { formatDate } from '../i18n/format';
import { i18n } from '../i18n';
import { localizeReservationNotice } from './reservationNotice';

const DIGEST_KEYS: Record<string, string> = {
    'reservation-ending-digest': 'ending',
    'reservation-overdue-digest': 'overdue',
    'reservation-prepaid-release-digest': 'prepaidRelease',
};

// The server stores `<order number> <end day>` lines and a `+N` tail; the portal words them.
export function localizeReservationDigest(item: NotificationItem): NotificationItem {
    const key = DIGEST_KEYS[item.sourceType];
    if (!key) return localizeReservationNotice(item);
    const { t } = i18n.global;
    const lines = item.message.split('\n').map(line => {
        if (line.startsWith('+')) return t('reservationDigest.more', { count: line.slice(1) });
        const [order, day] = line.split(' ');
        return t('reservationDigest.line', { order, date: formatDate(`${day}T00:00:00`) });
    });
    return {
        ...item,
        title: t(`reservationDigest.${key}.title`),
        message: `${t(`reservationDigest.${key}.intro`)}: ${lines.join('; ')}`,
    };
}
