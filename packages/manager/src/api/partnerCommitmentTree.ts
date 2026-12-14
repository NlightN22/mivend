import { adminApi } from './client';
import {
    ActivatePartnerCommitmentDocument,
    CancelPartnerCommitmentDocument,
    CreatePartnerCommitmentDocument,
    PartnerCommitmentListDocument,
    PartnerCommitmentTreeViewDocument,
    SavePartnerCommitmentDistributionDocument,
    UpdatePartnerCommitmentDocument,
    type CreatePartnerCommitmentInput,
    type PartnerCommitmentDistributionInput,
    type PartnerCommitmentHeaderFragment,
    type PartnerCommitmentTreeViewQuery,
    type UpdatePartnerCommitmentInput,
} from './generated/graphql';

export type PartnerCommitmentHeader = PartnerCommitmentHeaderFragment;
export type PartnerCommitmentTree = NonNullable<
    PartnerCommitmentTreeViewQuery['partnerCommitment']
>;
export type PartnerCommitmentFact = PartnerCommitmentTree['fact'];

export async function fetchPartnerCommitmentList(
    partnerId: string,
): Promise<PartnerCommitmentHeader[]> {
    return (await adminApi(PartnerCommitmentListDocument, { partnerId })).partnerCommitments;
}

export async function fetchPartnerCommitmentTree(
    id: string,
): Promise<PartnerCommitmentTree | null> {
    return (await adminApi(PartnerCommitmentTreeViewDocument, { id })).partnerCommitment ?? null;
}

export async function createPartnerCommitment(
    input: CreatePartnerCommitmentInput,
): Promise<PartnerCommitmentHeader> {
    return (await adminApi(CreatePartnerCommitmentDocument, { input })).createPartnerCommitment;
}

export async function updatePartnerCommitment(input: UpdatePartnerCommitmentInput): Promise<void> {
    await adminApi(UpdatePartnerCommitmentDocument, { input });
}

export async function savePartnerDistribution(
    input: PartnerCommitmentDistributionInput,
): Promise<void> {
    await adminApi(SavePartnerCommitmentDistributionDocument, { input });
}

export async function activatePartnerCommitment(
    id: string,
    expectedVersion: number,
    reason: string | null,
): Promise<void> {
    await adminApi(ActivatePartnerCommitmentDocument, { id, expectedVersion, reason });
}

export async function cancelPartnerCommitment(
    id: string,
    expectedVersion: number,
    reason: string | null,
): Promise<void> {
    await adminApi(CancelPartnerCommitmentDocument, { id, expectedVersion, reason });
}
