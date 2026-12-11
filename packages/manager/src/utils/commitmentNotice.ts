import type { NotificationItem } from '@mivend/ui-kit';

import { tr } from './lazyLabels';

const KEYS: Record<string, string> = {
    'contract-commitment-shortfall': 'shortfall',
    'contract-commitment-unreachable': 'unreachable',
};

// The server stores `<commitment number>|<percent>|<counterparty name>`; the portal words it.
export function localizeCommitmentNotice(item: NotificationItem): NotificationItem {
    const key = KEYS[item.sourceType];
    if (!key) return item;
    const [commitment = '', percent = '', counterparty = ''] = item.message.split('|');
    return {
        ...item,
        title: tr(`commitmentNotice.${key}.title`),
        message: tr(`commitmentNotice.${key}.message`, { commitment, percent, counterparty }),
    };
}
