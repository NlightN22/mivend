export const TRANSFER_STATUSES = [
    'draft',
    'submitted',
    'approved',
    'rejected',
    'returned',
    'cancelled',
    'failed',
] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

export type TransferOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface TransferCounterparty {
    counterpartyId: number;
    erpId: string;
    name: string;
}

export interface CreateTransferInput {
    fromTerritoryId: string;
    toTerritoryId: string;
    counterpartyIds: string[];
    reason: string;
    effectiveDate: string;
}

export interface TransferPreviewDto {
    requiresApproval: boolean;
    receivingHeadAdministratorId: string | null;
    receivingHeadName: string | null;
}

export interface TransferCounterpartyDto {
    counterpartyId: string;
    erpId: string;
    name: string;
}

export interface TransferRequestDto {
    id: string;
    uuid: string;
    number: string;
    fromTerritoryId: string;
    fromTerritoryName: string;
    toTerritoryId: string;
    toTerritoryName: string;
    counterparties: TransferCounterpartyDto[];
    counterpartyCount: number;
    reason: string;
    effectiveDate: string;
    status: TransferStatus;
    requiresApproval: boolean;
    approvalId: string | null;
    statusReason: string | null;
    initiatorAdministratorId: string;
    receivingHeadAdministratorId: string | null;
    createdAt: Date;
}

export interface TransferListOptions {
    take?: number | null;
    skip?: number | null;
}

export interface TransferTargetDto {
    id: string;
    name: string;
    departmentName: string | null;
    headAdministratorId: string;
}
