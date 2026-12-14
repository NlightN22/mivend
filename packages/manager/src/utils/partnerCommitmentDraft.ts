import type { PartnerCommitmentTree } from '../api/partnerCommitmentTree';
import type { PartnerCommitmentDistributionInput } from '../api/generated/graphql';

export interface DraftScope {
    scope: string;
    brandManufacturerId: string;
    productCategoryId: string;
}

export interface DraftContract extends DraftScope {
    uid: number;
    // The stored node this row came from, for its contract name and fact.
    sourceId: string | null;
    contractId: string;
    target: string;
    validFrom: string;
    validTo: string;
}

export interface DraftPart extends DraftScope {
    uid: number;
    sourceId: string | null;
    counterpartyId: string;
    target: string;
    contracts: DraftContract[];
}

let nextUid = 0;
const uid = (): number => ++nextUid;

export const emptyContract = (): DraftContract => ({
    uid: uid(),
    sourceId: null,
    contractId: '',
    scope: 'contract',
    brandManufacturerId: '',
    productCategoryId: '',
    target: '',
    validFrom: '',
    validTo: '',
});

export const emptyPart = (): DraftPart => ({
    uid: uid(),
    sourceId: null,
    counterpartyId: '',
    scope: 'contract',
    brandManufacturerId: '',
    productCategoryId: '',
    target: '',
    contracts: [],
});

// A stored numeric carries three fraction digits; the field shows it without trailing zeros.
export const plainNumber = (value: string): string =>
    value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;

export function draftOf(tree: PartnerCommitmentTree): DraftPart[] {
    return tree.parts.map(part => ({
        uid: uid(),
        sourceId: part.id,
        counterpartyId: part.counterpartyId,
        scope: part.scope,
        brandManufacturerId: part.brandManufacturerId ?? '',
        productCategoryId: part.productCategoryId ?? '',
        target: plainNumber(part.target),
        contracts: part.contracts.map(c => ({
            uid: uid(),
            sourceId: c.id,
            contractId: c.contractId,
            scope: c.scope,
            brandManufacturerId: c.brandManufacturerId ?? '',
            productCategoryId: c.productCategoryId ?? '',
            target: plainNumber(c.target),
            validFrom: c.validFrom ?? '',
            validTo: c.validTo ?? '',
        })),
    }));
}

const scopeFields = (
    row: DraftScope,
): { scope: string; brandManufacturerId: string | null; productCategoryId: string | null } => ({
    scope: row.scope,
    brandManufacturerId: row.scope === 'brand' ? row.brandManufacturerId : null,
    productCategoryId: row.scope === 'category' ? row.productCategoryId : null,
});

export function distributionParts(
    parts: readonly DraftPart[],
): PartnerCommitmentDistributionInput['parts'] {
    return parts.map(part => ({
        ...scopeFields(part),
        counterpartyId: part.counterpartyId,
        target: part.target.trim(),
        contracts: part.contracts.map(c => ({
            ...scopeFields(c),
            contractId: c.contractId,
            target: c.target.trim(),
            validFrom: c.validFrom || null,
            validTo: c.validTo || null,
        })),
    }));
}

const scopeComplete = (row: DraftScope): boolean =>
    (row.scope !== 'brand' || !!row.brandManufacturerId) &&
    (row.scope !== 'category' || !!row.productCategoryId);

const positive = (value: string): boolean =>
    /^\d+(\.\d+)?$/.test(value.trim()) && Number(value) > 0;

export const draftComplete = (parts: readonly DraftPart[]): boolean =>
    parts.every(
        part =>
            !!part.counterpartyId &&
            positive(part.target) &&
            scopeComplete(part) &&
            part.contracts.every(c => !!c.contractId && positive(c.target) && scopeComplete(c)),
    );

export interface Coverage {
    distributed: number;
    undistributed: number;
    surplus: number;
}

// Thousandths as integers, so 0.1 + 0.2 covers 0.3.
const thousandths = (value: string): number => Math.round((Number(value) || 0) * 1000);

export function coverageOf(target: string, children: ReadonlyArray<{ target: string }>): Coverage {
    const distributed = children.reduce((sum, c) => sum + thousandths(c.target), 0);
    const gap = thousandths(target) - distributed;
    return {
        distributed: distributed / 1000,
        undistributed: Math.max(gap, 0) / 1000,
        surplus: Math.max(-gap, 0) / 1000,
    };
}
