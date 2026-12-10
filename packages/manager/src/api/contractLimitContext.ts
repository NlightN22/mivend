import { adminApi } from './client';
import {
    ContractLimitChangeContextDocument,
    type ContractLimitChangeContextQuery,
} from './generated/graphql';

export type LimitContextView = ContractLimitChangeContextQuery['contractLimitChangeContext'];

export async function fetchLimitContext(contractId: string): Promise<LimitContextView> {
    return (await adminApi(ContractLimitChangeContextDocument, { contractId }))
        .contractLimitChangeContext;
}
