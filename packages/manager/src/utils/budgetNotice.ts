import type { NotificationItem } from '@mivend/ui-kit';

import { useCurrency } from '../composables/useCurrency';
import { tr } from './lazyLabels';

// The server stores `<activity number> <consumed> <budget>` in minor units; the portal words it.
export function localizeBudgetNotice(item: NotificationItem): NotificationItem {
    if (item.sourceType !== 'marketing-budget-exhausted') return item;
    const { formatMinorExact } = useCurrency();
    const [number = '', consumed = '', budget = ''] = item.message.split(' ');
    return {
        ...item,
        title: tr('marketing.budgetNotice.title'),
        message: tr('marketing.budgetNotice.message', {
            number,
            consumed: formatMinorExact(Number(consumed)),
            budget: formatMinorExact(Number(budget)),
        }),
    };
}
