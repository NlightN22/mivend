import { adminApi } from './client';
import {
    ContractCommitmentsDocument,
    CreateContractCommitmentDocument,
    DeactivateContractCommitmentDocument,
    DecideCommitmentDocument,
    UpdateContractCommitmentDocument,
    type CommitmentFulfilmentFieldsFragment,
    type ContractCommitmentFieldsFragment,
    type CreateContractCommitmentInput,
    type UpdateContractCommitmentInput,
} from './generated/graphql';

export type CommitmentView = ContractCommitmentFieldsFragment & {
    fulfilment?: CommitmentFulfilmentFieldsFragment | null;
    cutoffs?: CommitmentCutoffView[];
};

export interface CommitmentCutoffView {
    month: string;
    cutoffDate: string;
    state: string;
    ratio: string | null;
    consumed: string;
    planToDate: string;
    projected: string;
}

export const COMMITMENT_KINDS = ['volume', 'amount', 'weight'] as const;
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

export const COMMITMENT_RESOLUTIONS = ['limits-zeroed', 'terminated', 'kept'] as const;
export type CommitmentResolution = (typeof COMMITMENT_RESOLUTIONS)[number];

export async function decideCommitment(
    commitmentId: string,
    resolution: CommitmentResolution,
    reason: string | null,
): Promise<{ resolution: string; reason: string | null; decidedAt: string }> {
    return (await adminApi(DecideCommitmentDocument, { commitmentId, resolution, reason }))
        .decideCommitment;
}
