import {
    EXPIRING_DEFAULT_SORT,
    fetchExpiringContracts,
    type ExpiringContractRow,
} from '../api/contractsExpiring';
import { EXPIRING_COLUMNS } from '../components/contracts/expiringColumns';
import { usePlanCoverageList, type PlanCoverageListState } from './usePlanCoverageList';

export type ExpiringContractsState = PlanCoverageListState<ExpiringContractRow>;

// The worklist and the bulk select step are the same server list under their own URL prefix.
export function useExpiringContracts(urlPrefix: string): ExpiringContractsState {
    return usePlanCoverageList<ExpiringContractRow>({
        urlPrefix,
        columns: EXPIRING_COLUMNS,
        defaultSort: EXPIRING_DEFAULT_SORT,
        fetch: query => fetchExpiringContracts(query),
    });
}
