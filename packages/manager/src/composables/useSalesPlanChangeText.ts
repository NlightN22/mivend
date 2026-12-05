import { useI18n } from 'vue-i18n';
import { formatDate } from '../i18n/format';
import type { SalesPlanChangeFacts } from '../api/salesPlanChanges';

// One sentence for a range change or a territory transfer, as pending and dismissed lists show it.
export function useSalesPlanChangeText(): (change: Omit<SalesPlanChangeFacts, 'id'>) => string {
    const { t } = useI18n();
    return change => {
        const { customers, products } = change;
        const base = { date: formatDate(change.effectiveFrom), territory: change.territoryName };
        if (change.kind === 'range') {
            return t(
                'salesPlans.rangeChanges.line',
                {
                    ...base,
                    n: products,
                    customers: t(
                        'salesPlans.rangeChanges.lineCustomers',
                        { n: customers },
                        customers,
                    ),
                },
                products,
            );
        }
        if (products > 0) {
            return t(`salesPlanChanges.${change.kind}Products`, { ...base, products, customers });
        }
        return t(`salesPlanChanges.${change.kind}`, { ...base, n: customers }, customers);
    };
}
