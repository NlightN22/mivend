import type { CommitmentScope } from '@mivend/plugin-counterparty';

export const PARTNER_COMMITMENT_STATUSES = ['draft', 'effective', 'cancelled'] as const;
export type PartnerCommitmentStatus = (typeof PARTNER_COMMITMENT_STATUSES)[number];

export const MAX_PARTNER_COMMITMENTS = 40;
export const MAX_COUNTERPARTY_PARTS = 100;
export const MAX_CONTRACT_PARTS = 200;

export interface ScopeRef {
    scope: CommitmentScope | string;
    brandManufacturerId?: string | null;
    productCategoryId?: string | null;
}

export interface ContractPartInput extends ScopeRef {
    contractId: string;
    target: string;
    validFrom?: string | null;
    validTo?: string | null;
}

export interface CounterpartyPartInput extends ScopeRef {
    counterpartyId: string;
    target: string;
    contracts: ContractPartInput[];
}

export interface PartnerCommitmentHeaderInput extends ScopeRef {
    kind: string;
    currency?: string | null;
    target: string;
    mode: string;
    validFrom: string;
    validTo: string;
}

export interface PartnerCommitmentCreateInput extends PartnerCommitmentHeaderInput {
    partnerId: string;
}

export interface PartnerCommitmentUpdateInput extends Partial<
    Omit<PartnerCommitmentHeaderInput, 'kind' | 'currency'>
> {
    id: string;
    expectedVersion: number;
}

export interface DistributionInput {
    id: string;
    expectedVersion: number;
    parts: CounterpartyPartInput[];
    reason?: string | null;
}

// Lock order: the partner's set (blocks creation), then single commitments, then contracts.
export const commitmentSetLockKey = (partnerId: number): string =>
    `partner-commitments:${partnerId}`;
export const commitmentLockKey = (commitmentId: number): string =>
    `partner-commitment:${commitmentId}`;

export const scopeKey = (ref: ScopeRef): string =>
    `${ref.scope}:${ref.brandManufacturerId ?? ''}:${ref.productCategoryId ?? ''}`;

// Keeps only the reference that belongs to the scope.
export const cleanScope = (
    ref: ScopeRef,
): {
    scope: string;
    brandManufacturerId: string | null;
    productCategoryId: string | null;
} => ({
    scope: ref.scope,
    brandManufacturerId: ref.scope === 'brand' ? (ref.brandManufacturerId ?? null) : null,
    productCategoryId: ref.scope === 'category' ? (ref.productCategoryId ?? null) : null,
});
