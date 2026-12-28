import type { NotificationItem } from '@mivend/ui-kit';

import { formatDate } from '../i18n/format';
import { tr } from './lazyLabels';

const KEYS: Record<string, string> = {
    'contract-commitment-shortfall': 'shortfall',
    'contract-commitment-unreachable': 'unreachable',
    'contract-commitment-forecast': 'forecast',
};

// The server stores `<commitment number>|<percent>|<counterparty name>[|<end date>]`; the portal words it.
export function localizeCommitmentNotice(item: NotificationItem): NotificationItem {
    const key = KEYS[item.sourceType];
    if (!key) return item;
    const [commitment = '', percent = '', counterparty = '', end = ''] = item.message.split('|');
    return {
        ...item,
        title: tr(`commitmentNotice.${key}.title`),
        message: tr(`commitmentNotice.${key}.message`, {
            commitment,
            percent,
            counterparty,
            date: end ? formatDate(`${end}T00:00:00`) : '',
        }),
    };
}
