import type { PartnerCommitmentHeader } from '../api/partnerCommitmentTree';

export interface CommitmentOption {
    id: string;
    partnerId: string;
    uuid: string;
    number: string;
    scope: string;
    kind: string;
    scopeName: string;
    target: string;
    currency: string;
    from: string;
    to: string;
}

export interface CommitmentNames {
    brands: ReadonlyMap<string, string>;
    categories: ReadonlyMap<string, string>;
}

// In effect, in money or in kilograms; a money goal takes money only (the server checks unit and period).
export const isGoalCommitment = (c: PartnerCommitmentHeader): boolean =>
    c.status === 'effective' && (c.kind === 'weight' || (c.kind === 'amount' && !!c.currency));

// The name of the brand or category the commitment is about; empty when it is the whole contract or not resolved.
export function toCommitmentOption(
    c: PartnerCommitmentHeader,
    names: CommitmentNames,
): CommitmentOption {
    const scopeName =
        (c.scope === 'brand' && c.brandManufacturerId
            ? names.brands.get(c.brandManufacturerId)
            : c.scope === 'category' && c.productCategoryId
              ? names.categories.get(c.productCategoryId)
              : '') ?? '';
    return {
        id: c.id,
        partnerId: c.partnerId,
        uuid: c.uuid,
        number: c.number,
        scope: c.scope,
        kind: c.kind,
        scopeName,
        target: c.target,
        currency: c.currency ?? '',
        from: c.validFrom,
        to: c.validTo,
    };
}
