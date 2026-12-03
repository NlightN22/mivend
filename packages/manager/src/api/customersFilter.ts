import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { buildCustomersColumns } from '../components/customers/customersColumns';
import type { CounterpartyFilterParameter } from './generated/graphql';

export const CUSTOMERS_FILTER_COLUMNS = toFilterColumns(
    buildCustomersColumns({ managerFilter: true }),
);

export function conditionsToCustomersFilter(
    conditions: FilterCondition[],
): CounterpartyFilterParameter | undefined {
    const filter = toVendureFilter(conditions, CUSTOMERS_FILTER_COLUMNS);
    return Object.keys(filter).length ? (filter as CounterpartyFilterParameter) : undefined;
}
