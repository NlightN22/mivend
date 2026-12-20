import type { NotificationItem } from '@mivend/ui-kit';

import { RESERVATION_FAILURE_LABEL } from '../api/orders';
import { localizeBudgetNotice } from './budgetNotice';
import { localizeCommitmentNotice } from './commitmentNotice';
import { te, tr } from './lazyLabels';

const REFUSED = 'reservation-refused';
const POINT_EXPIRED = 'point-confirmation-expired';

// The server stores `<order number> <code>` (and the detail lines for a refused reserve); the portal words them.
export function localizeReservationNotice(item: NotificationItem): NotificationItem {
    const [head = '', ...detail] = item.message.split('\n');
    const [order = '', code = ''] = head.split(' ');
    if (item.sourceType === REFUSED) {
        const reason = RESERVATION_FAILURE_LABEL[code] ?? code;
        return {
            ...item,
            title: tr('reservationNotice.refused.title'),
            message: [tr('reservationNotice.refused.message', { order, reason }), ...detail].join(
                ' ',
            ),
        };
    }
    if (item.sourceType === POINT_EXPIRED) {
        const key = `reservationNotice.pointExpired.reason.${code}`;
        return {
            ...item,
            title: tr('reservationNotice.pointExpired.title'),
            message: tr('reservationNotice.pointExpired.message', {
                order,
                reason: te(key) ? tr(key) : tr('reservationNotice.pointExpired.reason.refused'),
            }),
        };
    }
    return localizeBudgetNotice(localizeCommitmentNotice(item));
}
