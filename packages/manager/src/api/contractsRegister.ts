import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { adminApi } from './client';
import {
    ContractsRegisterDocument,
    type ContractsRegisterQuery,
    type RegisterContractFilterParameter,
} from './generated/graphql';
import { REGISTER_COLUMNS } from '../components/contracts/registerColumns';
import type { CardTabSort } from '../composables/useCardTabList';
import type { CoverageListQuery } from './planCoverage';

export type RegisterContractRow = ContractsRegisterQuery['contractsRegister']['items'][number];

export const REGISTER_FILTER_COLUMNS = toFilterColumns(REGISTER_COLUMNS);
export const REGISTER_DEFAULT_SORT: CardTabSort = { field: 'contractDate', dir: 'DESC' };

// The search box matches the contract number by contains; the builder conditions add the rest.
export function toRegisterFilter(
    query: Pick<CoverageListQuery, 'search' | 'conditions' | 'columns'>,
): RegisterContractFilterParameter | undefined {
    const filter: RegisterContractFilterParameter = {
        ...toVendureFilter(query.conditions, query.columns),
    };
    const search = query.search.trim();
    if (search) filter.number = { contains: search };
    return Object.keys(filter).length ? filter : undefined;
}

export async function fetchContractsRegister(
    query: CoverageListQuery,
): Promise<{ items: RegisterContractRow[]; totalItems: number }> {
    const result = await adminApi(ContractsRegisterDocument, {
        options: {
            skip: query.skip,
            take: query.take,
            filter: toRegisterFilter(query),
            sort: { [query.sort.field]: query.sort.dir },
        },
    });
    return result.contractsRegister;
}
