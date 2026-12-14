import type { RequestContext } from '@vendure/core';

export interface RebateScopeOwner {
    kind: 'agreement' | 'program';
    uuid: string;
}

// ERP ids; values of one list are alternatives, different lists of one condition must all hold.
export interface RebateGoodsCondition {
    productIds?: string[];
    manufacturerIds?: string[];
    productCategoryIds?: string[];
}

export interface RebateTurnoverFilter {
    // Counterparty ids whose sales count; null means all of the partner's.
    counterpartyIds: number[] | null;
    // A line has to match any of these (when given) and none of the excluded ones.
    include: RebateGoodsCondition[];
    exclude: RebateGoodsCondition[];
}

export interface RebateTurnoverFilterProvider {
    // Null when the conditions cannot be applied, or a program participant is not inside its scope.
    filter(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | null>;
}

export const scopeOwnerOf = (basis: {
    uuid: string;
    programUuid: string | null;
}): RebateScopeOwner =>
    basis.programUuid
        ? { kind: 'program', uuid: basis.programUuid }
        : { kind: 'agreement', uuid: basis.uuid };
