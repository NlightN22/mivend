import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { SALES_PLANS_COLUMNS } from '../components/sales-plans/salesPlansColumns';
import type { SalesPlanFilterParameter } from './generated/graphql';

export const SALES_PLANS_FILTER_COLUMNS = toFilterColumns(SALES_PLANS_COLUMNS);

export function conditionsToSalesPlansFilter(
    conditions: FilterCondition[],
): SalesPlanFilterParameter | undefined {
    const filter = toVendureFilter(conditions, SALES_PLANS_FILTER_COLUMNS);
    return Object.keys(filter).length ? (filter as SalesPlanFilterParameter) : undefined;
}
