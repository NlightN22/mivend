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
export const TRANSFER_LEGACY_KEY = 'TRANSFER_LEGACY_KEY';
export const TRANSFER_COUNTERPARTIES_CHANGED = 'TRANSFER_COUNTERPARTIES_CHANGED';

export type TransferKind = (typeof TRANSFER_KINDS)[number];

export type TransferOutcome = 'approved' | 'rejected' | 'returned' | 'cancelled';

export interface TransferCounterparty {
    counterpartyId: number;
    erpId: string;
    name: string;
}

export interface TransferPartner {
    partnerId: number;
    partnerUuid: string;
    number: string;
    name: string;
}

export interface CreateTransferInput {
    fromTerritoryId: string;
    toTerritoryId: string;
    partnerIds: string[];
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

export interface TransferPartnerDto {
    partnerId: string;
    partnerUuid: string;
    number: string | null;
    name: string | null;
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
    partners: TransferPartnerDto[];
    partnerCount: number;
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
