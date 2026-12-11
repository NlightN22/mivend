import { adminApi } from './client';
import {
    ContractCommitmentsDocument,
    CreateContractCommitmentDocument,
    DeactivateContractCommitmentDocument,
    UpdateContractCommitmentDocument,
    type CommitmentFulfilmentFieldsFragment,
    type ContractCommitmentFieldsFragment,
    type CreateContractCommitmentInput,
    type UpdateContractCommitmentInput,
} from './generated/graphql';

export type CommitmentView = ContractCommitmentFieldsFragment & {
    fulfilment?: CommitmentFulfilmentFieldsFragment | null;
};

export const COMMITMENT_KINDS = ['volume', 'amount'] as const;
export const COMMITMENT_MODES = ['target', 'enforced'] as const;
export const COMMITMENT_SCOPES = ['contract', 'brand', 'category'] as const;

export async function fetchContractCommitments(contractId: string): Promise<CommitmentView[]> {
    return (await adminApi(ContractCommitmentsDocument, { contractId })).contractCommitments;
}

export async function createCommitment(
    input: CreateContractCommitmentInput,
): Promise<CommitmentView> {
    return (await adminApi(CreateContractCommitmentDocument, { input })).createContractCommitment;
}

export async function updateCommitment(
    input: UpdateContractCommitmentInput,
): Promise<CommitmentView> {
    return (await adminApi(UpdateContractCommitmentDocument, { input })).updateContractCommitment;
}

export async function deactivateCommitment(id: string, reason: string): Promise<CommitmentView> {
    return (await adminApi(DeactivateContractCommitmentDocument, { id, reason }))
        .deactivateContractCommitment;
}
