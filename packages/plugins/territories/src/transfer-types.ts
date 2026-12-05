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

export const TRANSFER_KINDS = ['counterparty', 'product'] as const;
export type TransferKind = (typeof TRANSFER_KINDS)[number];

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
}

export interface TransferPreviewDto {
    effectiveDate: string;
    receivingHeadAdministratorId: string;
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
    kind: TransferKind;
    productCount: number;
    products: Array<{ id: string; erpId: string | null; name: string }>;
    affectedCustomerCount: number;
    fromTerritoryId: string;
    fromTerritoryName: string;
    toTerritoryId: string;
    toTerritoryName: string;
    counterparties: TransferCounterpartyDto[];
    counterpartyCount: number;
    reason: string;
    effectiveDate: string;
    status: TransferStatus;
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

export interface TransferTargetOptions extends TransferListOptions {
    search?: string | null;
    // The territory type of the targets, primary by default.
    type?: string | null;
}

export interface TransferTargetDto {
    id: string;
    name: string;
    departmentName: string | null;
    headAdministratorId: string;
}
