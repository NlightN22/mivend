import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildErpDiscountsColumns } from '../components/discounts/erpDiscountsColumns';
import type { DiscountSetupFilterParameter } from './generated/graphql';

export const ERP_DISCOUNTS_FILTER_COLUMNS = toFilterColumns(buildErpDiscountsColumns());

export function conditionsToErpDiscountsFilter(
    conditions: FilterCondition[],
): DiscountSetupFilterParameter | undefined {
    const filter = toVendureFilter(conditions, ERP_DISCOUNTS_FILTER_COLUMNS);
    return Object.keys(filter).length ? (filter as DiscountSetupFilterParameter) : undefined;
}
