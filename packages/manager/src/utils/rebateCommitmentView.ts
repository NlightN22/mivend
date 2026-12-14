import type { RebateCommitment } from '../api/rebate';

export interface CommitmentOption {
    uuid: string;
    number: string;
    contractId: string;
    counterparty: string;
    scope: string;
    scopeName: string;
    kind: string;
    target: string;
    currency: string | null;
    from: string | null;
    to: string | null;
}

export interface CommitmentNames {
    brands: ReadonlyMap<string, string>;
    categories: ReadonlyMap<string, string>;
}

// The name of the brand or category the commitment is about; empty when it is the whole contract or not resolved.
export function toCommitmentOption(
    c: RebateCommitment,
    counterparty: string,
    names: CommitmentNames,
): CommitmentOption {
    const scopeName =
        (c.scope === 'brand' && c.brandManufacturerId
            ? names.brands.get(c.brandManufacturerId)
            : c.scope === 'category' && c.productCategoryId
              ? names.categories.get(c.productCategoryId)
              : '') ?? '';
    return {
        uuid: c.uuid,
        number: c.number,
        contractId: c.contractId,
        counterparty,
        scope: c.scope,
        scopeName,
        kind: c.kind,
        target: c.target,
        currency: c.currency,
        from: c.effectiveFrom,
        to: c.effectiveTo,
    };
}

export const hasCommitmentPeriod = (o: CommitmentOption): boolean => !!o.from && !!o.to;
