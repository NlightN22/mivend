import { adminApi } from './client';
import {
    ContractLimitChangeRequestsDocument,
    type ContractLimitChangeFieldsFragment,
} from './generated/graphql';

export type LimitChangeRequestView = ContractLimitChangeFieldsFragment;

export async function fetchLimitChangeRequests(
    contractId: string,
): Promise<LimitChangeRequestView[]> {
    return (await adminApi(ContractLimitChangeRequestsDocument, { contractId }))
        .contractLimitChangeRequests;
}
