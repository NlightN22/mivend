import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import type { FilterColumn } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { entityColumn } from '../../api/entityFilters';
import { DISCOUNT_FILTER_KEYS, DISCOUNT_GROUP_KEYS } from '../../api/discountBonus';
import { buildEntityFilterColumns } from '../../api/orderAnalyticsFilter';
import type { OrderAnalyticsGroupKind } from '../../api/generated/graphql';
import { i18n } from '../../i18n';

const NOT_FILTERED = { type: 'none' } as const;
const t = (key: string): string => i18n.global.t(`analytics.discounts.${key}`);

// Customer and manufacturer go through the shared analytics adapter; the partner picker is the registry's own.
export function buildDiscountFilterColumns(
    offeredGroups: OrderAnalyticsGroupKind[],
    withPartners: boolean,
): FilterColumn[] {
    const columns = buildEntityFilterColumns(
        DISCOUNT_FILTER_KEYS,
        'discounts',
        offeredGroups,
        DISCOUNT_GROUP_KEYS,
    );
    if (withPartners) {
        columns.push(
            entityColumn('partner', {
                key: 'partner',
                label: t('filters.partner'),
                nullable: false,
            }),
        );
    }
    return columns;
}

// Columns for reading a link before the pickers' catalogs load: every group operator is accepted.
export const discountUrlColumns = (): FilterColumn[] =>
    buildDiscountFilterColumns(Object.values(DISCOUNT_GROUP_KEYS), true);

function numberColumn(field: string, width: number, priority: number): AdvancedDataTableColumn {
    return {
        field,
        header: t(`columns.${field}`),
        sortField: field,
        align: 'end',
        width,
        minWidth: width,
        priority,
        filterConfig: NOT_FILTERED,
    };
}

// The discount columns exist only when the discounts data is wired; the server never sends made-up numbers.
export function buildDiscountColumns(withDiscounts: boolean): AdvancedDataTableColumn[] {
    return [
        {
            field: 'title',
            header: t('columns.title'),
            sortField: 'title',
            width: 260,
            minWidth: 160,
            priority: 10,
            required: true,
            filterConfig: NOT_FILTERED,
            mobile: { primary: true },
        },
        numberColumn('revenueNet', 170, 9),
        ...(withDiscounts
            ? [numberColumn('discount', 150, 8), numberColumn('discountShare', 210, 6)]
            : []),
        numberColumn('retroBonus', 150, 7),
        numberColumn('retroBonusShare', 230, 5),
    ];
}
