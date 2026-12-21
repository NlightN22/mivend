import type { RequestContext } from '@vendure/core';

import type { RebateScopeDescription } from './rebate-scope-description';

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
    // Last counted day per counterparty id; one absent is not cut.
    countedUntil?: Record<string, string>;
    // A line has to match any of these (when given) and none of the excluded ones.
    include: RebateGoodsCondition[];
    exclude: RebateGoodsCondition[];
}

export interface RebateTurnoverFilterProvider {
    // Gives a successor agreement the conditions of its predecessor.
    copy?(ctx: RequestContext, fromUuid: string, toUuid: string): Promise<void>;
    // 'outside': a program participant is definitely not in the program scope; null: it cannot be computed.
    filter(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | 'outside' | null>;
    describe(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid?: string,
    ): Promise<RebateScopeDescription>;
}

export const scopeOwnerOf = (basis: {
    uuid: string;
    programUuid: string | null;
}): RebateScopeOwner =>
    basis.programUuid
        ? { kind: 'program', uuid: basis.programUuid }
        : { kind: 'agreement', uuid: basis.uuid };
