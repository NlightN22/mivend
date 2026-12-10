import { adminApi } from './client';
import {
    ContractLimitChangePreviewDocument,
    ContractLimitChangeRequestsDocument,
    RequestContractLimitChangeDocument,
    type ContractLimitChangeFieldsFragment,
    type ContractLimitChangeInput,
    type ContractLimitChangePreviewQuery,
} from './generated/graphql';

export type LimitChangeRequestView = ContractLimitChangeFieldsFragment;
export type LimitChangePreviewView = ContractLimitChangePreviewQuery['contractLimitChangePreview'];

export async function fetchLimitChangeRequests(
    contractId: string,
): Promise<LimitChangeRequestView[]> {
    return (await adminApi(ContractLimitChangeRequestsDocument, { contractId }))
        .contractLimitChangeRequests;
}

export async function previewLimitChange(
    input: ContractLimitChangeInput,
): Promise<LimitChangePreviewView> {
    return (await adminApi(ContractLimitChangePreviewDocument, { input }))
        .contractLimitChangePreview;
}

export async function requestLimitChange(
    input: ContractLimitChangeInput,
): Promise<LimitChangeRequestView> {
    return (await adminApi(RequestContractLimitChangeDocument, { input }))
        .requestContractLimitChange;
}
