import { toVendureFilter } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { toFilterColumns } from '@mivend/ui-kit/src/components/MvAdvancedDataTable/advancedDataTableTypes';
import { adminApi } from './client';
import {
    ExpiringContractsDocument,
    type ExpiringContractFilterParameter,
    type ExpiringContractsQuery,
} from './generated/graphql';
import { EXPIRING_COLUMNS } from '../components/contracts/expiringColumns';
import type { CardTabSort } from '../composables/useCardTabList';
import type { CoverageListQuery } from './planCoverage';

export type ExpiringContractRow = ExpiringContractsQuery['contractsExpiring']['items'][number];

export const EXPIRING_FILTER_COLUMNS = toFilterColumns(EXPIRING_COLUMNS);
export const EXPIRING_DEFAULT_SORT: CardTabSort = { field: 'validTo', dir: 'ASC' };

// The search box matches the contract number by contains; the builder conditions add the rest.
export function toExpiringFilter(
    query: Pick<CoverageListQuery, 'search' | 'conditions' | 'columns'>,
): ExpiringContractFilterParameter | undefined {
    const filter: ExpiringContractFilterParameter = {
        ...toVendureFilter(query.conditions, query.columns),
    };
    const search = query.search.trim();
    if (search) filter.number = { contains: search };
    return Object.keys(filter).length ? filter : undefined;
}

export async function fetchExpiringContracts(
    query: CoverageListQuery,
    withinDays?: number,
): Promise<{ items: ExpiringContractRow[]; totalItems: number }> {
    const result = await adminApi(ExpiringContractsDocument, {
        withinDays,
        options: {
            skip: query.skip,
            take: query.take,
            filter: toExpiringFilter(query),
            sort: { [query.sort.field]: query.sort.dir },
        },
    });
    return result.contractsExpiring;
}
