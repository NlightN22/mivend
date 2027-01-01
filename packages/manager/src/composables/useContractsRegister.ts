import {
    REGISTER_DEFAULT_SORT,
    fetchContractsRegister,
    type RegisterContractRow,
} from '../api/contractsRegister';
import { REGISTER_COLUMNS } from '../components/contracts/registerColumns';
import { usePlanCoverageList, type PlanCoverageListState } from './usePlanCoverageList';

export type ContractsRegisterState = PlanCoverageListState<RegisterContractRow>;

export function useContractsRegister(urlPrefix: string): ContractsRegisterState {
    return usePlanCoverageList<RegisterContractRow>({
        urlPrefix,
        columns: REGISTER_COLUMNS,
        defaultSort: REGISTER_DEFAULT_SORT,
        fetch: query => fetchContractsRegister(query),
    });
}
