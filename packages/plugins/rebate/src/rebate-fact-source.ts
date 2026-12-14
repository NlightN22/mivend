import type { RequestContext } from '@vendure/core';

import type {
    RebateScopeOwner,
    RebateTurnoverFilter,
    RebateTurnoverFilterProvider,
} from './rebate-turnover-filter';

export interface RebateTurnover {
    // Shipped sales net of returns without VAT in the agreement currency, minor units, for the whole interval.
    amount: number;
    dataDate: Date;
}

export interface RebateFactSource {
    turnover(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        filter?: RebateTurnoverFilter,
    ): Promise<RebateTurnover | null>;
}

// The analytics adapter registers itself here; without one every fact is unknown, never zero.
export class RebateFactPort {
    private source: RebateFactSource | null = null;
    private filters: RebateTurnoverFilterProvider | null = null;

    register(source: RebateFactSource): void {
        this.source = source;
    }

    // Scopes can be saved only where commercial-scope runs, and it registers here.
    registerFilter(provider: RebateTurnoverFilterProvider): void {
        this.filters = provider;
    }

    // Undefined: the document has no conditions; null: they cannot be applied.
    async scopeFilter(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | null | undefined> {
        return this.filters?.filter(ctx, owner, partnerUuid);
    }

    // The owner is required so that no reader counts the whole turnover by omission.
    async turnover(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
    ): Promise<RebateTurnover | null> {
        if (!this.source) return null;
        const filter = await this.scopeFilter(ctx, owner, partnerUuid);
        if (filter === null) return null;
        return this.source.turnover(ctx, partnerUuid, currency, from, to, filter);
    }
}
