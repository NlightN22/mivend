import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { adminApi } from './client';
import {
    CancelTerritoryTransferRequestDocument,
    CreateTerritoryTransferRequestDocument,
    SubmitTerritoryTransferRequestDocument,
    TerritoryTransferPreviewDocument,
    TerritoryTransferTargetsDocument,
    TerritoryTransfersPageDocument,
    type TerritoryTransferPreviewQuery,
    type TerritoryTransfersPageQuery,
} from './generated/graphql';

export type TerritoryTransferItem =
    TerritoryTransfersPageQuery['territoryTransferRequests']['items'][number];
export type TerritoryTransferPreview = TerritoryTransferPreviewQuery['territoryTransferPreview'];

const TRANSFER_STATUS_VARIANT: Record<string, StatusBadgeVariant> = {
    draft: 'neutral',
    submitted: 'info',
    approved: 'success',
    rejected: 'danger',
    returned: 'warning',
    cancelled: 'neutral',
    failed: 'danger',
};

export const transferStatusVariant = (status: string): StatusBadgeVariant =>
    TRANSFER_STATUS_VARIANT[status] ?? 'neutral';

// A request still waiting for a decision can be withdrawn by its author.
export const canCancelTransfer = (status: string): boolean =>
    status === 'draft' || status === 'submitted';

export async function fetchTerritoryTransfers(
    territoryId: string,
    options: { take: number; skip: number },
): Promise<{ items: TerritoryTransferItem[]; totalItems: number }> {
    return (await adminApi(TerritoryTransfersPageDocument, { territoryId, options }))
        .territoryTransferRequests;
}

export async function fetchTransferTargets(
    channelId: string,
    options: { take: number; search?: string },
): Promise<Array<{ id: string; name: string; departmentName: string | null }>> {
    return (await adminApi(TerritoryTransferTargetsDocument, { channelId, options }))
        .territoryTransferTargets.items;
}

export async function fetchTransferPreview(
    fromTerritoryId: string,
    toTerritoryId: string,
): Promise<TerritoryTransferPreview> {
    return (await adminApi(TerritoryTransferPreviewDocument, { fromTerritoryId, toTerritoryId }))
        .territoryTransferPreview;
}

export interface TransferDraft {
    fromTerritoryId: string;
    toTerritoryId: string;
    counterpartyIds: string[];
    reason: string;
    effectiveDate: string;
}

// Create then submit; a failed submit leaves a draft the author can cancel from the list.
export async function requestTerritoryTransfer(input: TransferDraft): Promise<string> {
    const { id } = (await adminApi(CreateTerritoryTransferRequestDocument, { input }))
        .createTerritoryTransferRequest;
    return (await adminApi(SubmitTerritoryTransferRequestDocument, { id }))
        .submitTerritoryTransferRequest.status;
}

export async function cancelTerritoryTransfer(id: string): Promise<void> {
    await adminApi(CancelTerritoryTransferRequestDocument, { id });
}
