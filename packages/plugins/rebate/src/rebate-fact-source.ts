import type { RequestContext } from '@vendure/core';

import type { AssortmentItemRef } from './rebate-assortment';
import type { SalesLine } from './rebate-sales-lines';
import type { RebateVolumeSource } from './rebate-volume';
import { NO_SCOPE_DESCRIPTION, type RebateScopeDescription } from './rebate-scope-description';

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
    // Per item, whether its net shipped quantity over the interval is above zero; null is unknown.
    boughtItems(
        ctx: RequestContext,
        partnerUuid: string,
        from: string,
        to: string,
        items: AssortmentItemRef[],
        filter?: RebateTurnoverFilter,
    ): Promise<boolean[] | null>;
}

// The analytics adapter registers itself here; without one every fact is unknown, never zero.
export class RebateFactPort {
    private source: RebateFactSource | null = null;
    private filters: RebateTurnoverFilterProvider | null = null;

    private volumes: RebateVolumeSource | null = null;

    registerVolume(source: RebateVolumeSource): void {
        this.volumes = source;
    }

    async volume(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
    ): Promise<number | null> {
        return (await this.volumes?.volume(ctx, partnerUuid, currency, from, to, owner)) ?? null;
    }

    async weigh(ctx: RequestContext, lines: SalesLine[]): Promise<number | null> {
        return (await this.volumes?.weigh(ctx, lines)) ?? null;
    }

    register(source: RebateFactSource): void {
        this.source = source;
    }

    // Scopes can be saved only where commercial-scope runs, and it registers here.
    registerFilter(provider: RebateTurnoverFilterProvider): void {
        this.filters = provider;
    }

    async describeScopes(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid?: string,
    ): Promise<RebateScopeDescription> {
        return (await this.filters?.describe(ctx, owner, partnerUuid)) ?? NO_SCOPE_DESCRIPTION;
    }

    async scopeFilter(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | 'outside' | null> {
        return (await this.filters?.filter(ctx, owner, partnerUuid)) ?? null;
    }

    // Tells "not participating" from "unknown" when the turnover is null.
    async isOutsideScope(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<boolean> {
        return (await this.filters?.filter(ctx, owner, partnerUuid)) === 'outside';
    }

    // Undefined: the document has no conditions; 'outside' or null: no sales can be named.
    linesScope(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | 'outside' | null | undefined> {
        return this.filters
            ? this.filters.filter(ctx, owner, partnerUuid)
            : Promise.resolve(undefined);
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
        const scoped = await this.scoped(ctx, owner, partnerUuid);
        if (!scoped) return null;
        return scoped.source.turnover(ctx, partnerUuid, currency, from, to, scoped.filter);
    }

    async boughtItems(
        ctx: RequestContext,
        partnerUuid: string,
        from: string,
        to: string,
        items: AssortmentItemRef[],
        owner: RebateScopeOwner,
    ): Promise<boolean[] | null> {
        const scoped = await this.scoped(ctx, owner, partnerUuid);
        if (!scoped) return null;
        return scoped.source.boughtItems(ctx, partnerUuid, from, to, items, scoped.filter);
    }

    // Undefined filter: the document has no conditions; null or outside: nothing to apply to the sales.
    private async scoped(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<{ source: RebateFactSource; filter?: RebateTurnoverFilter } | null> {
        if (!this.source) return null;
        const filter = await this.filters?.filter(ctx, owner, partnerUuid);
        if (filter === null || filter === 'outside') return null;
        return { source: this.source, filter };
    }
}
