import type { RequestContext } from '@vendure/core';

import type { AssortmentItemRef } from './rebate-assortment';
import { commitmentGoods, type CommitmentTerms } from './rebate-fulfilment';
import type { RebateSalesLinesPort } from './rebate-sales-lines';
import { saleIds, unpaidOf } from './rebate-paid-base';
import type { RebatePaymentPort } from './rebate-payment-port';
import { isWeighed, volumeOf, type VolumeFact } from './rebate-volume';
import { NO_SCOPE_DESCRIPTION, type RebateScopeDescription } from './rebate-scope-description';

import type {
    RebateGoodsCondition,
    RebateScopeOwner,
    RebateTurnoverFilter,
    RebateTurnoverFilterProvider,
} from './rebate-turnover-filter';

export interface RebateTurnover {
    // Shipped sales net of returns without VAT in the agreement currency, minor units, for the whole interval.
    amount: number;
    dataDate: Date;
}

export type RebateContractCuts = (
    ctx: RequestContext,
    agreementUuid: string,
) => Promise<Record<string, string>>;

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

    private cuts: RebateContractCuts | null = null;

    private lines: RebateSalesLinesPort | null = null;
    private payments: RebatePaymentPort | null = null;

    useContractCuts(cuts: RebateContractCuts): void {
        this.cuts = cuts;
    }

    usePayments(payments: RebatePaymentPort): void {
        this.payments = payments;
    }

    useLines(lines: RebateSalesLinesPort): void {
        this.lines = lines;
    }

    // Weight and money of the same sales lines, dated as analytics computed them; null is unknown.
    async volume(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
        goods?: RebateGoodsCondition,
    ): Promise<VolumeFact | null> {
        let asOf: Date | null = null;
        const rows = await this.lines?.lines(ctx, owner, {
            partnerUuid,
            currency,
            from,
            to,
            goods,
            onDataAsOf: date => {
                if (!asOf || date < asOf) asOf = date;
            },
        });
        // Nothing was asked for a partner without counterparties.
        if (!rows) return null;
        const figure = volumeOf(rows);
        const dataDate = asOf ?? new Date();
        if (!this.payments?.available) return { ...figure, dataDate, unpaidAmount: 0 };
        const shares = await this.payments.paidShares(ctx, partnerUuid, saleIds(rows));
        if (!shares) return null;
        const unpaid = unpaidOf(rows.filter(isWeighed), shares);
        return {
            ...figure,
            volumeKg: figure.volumeKg - unpaid.grams / 1000,
            amount: figure.amount - unpaid.amount,
            unpaidAmount: unpaid.amount,
            dataDate,
        };
    }

    // Purchases under a commitment: the paid sales lines of its goods, in money or in kilograms; null is unknown.
    async commitment(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
        terms: CommitmentTerms,
    ): Promise<VolumeFact | (Omit<VolumeFact, 'volumeKg'> & { volumeKg: null }) | null> {
        const goods = commitmentGoods(terms);
        if (terms.kind === 'weight') {
            return this.volume(ctx, partnerUuid, currency, from, to, owner, goods);
        }
        let asOf: Date | null = null;
        const rows = await this.lines?.lines(ctx, owner, {
            partnerUuid,
            currency,
            from,
            to,
            goods,
            onDataAsOf: date => {
                if (!asOf || date < asOf) asOf = date;
            },
        });
        if (!rows) return null;
        const total = rows.reduce((sum, l) => sum + l.baseAmount, 0);
        const figure = { volumeKg: null, unweighedAmount: 0, dataDate: asOf ?? new Date() };
        if (!this.payments?.available) return { ...figure, amount: total, unpaidAmount: 0 };
        const shares = await this.payments.paidShares(ctx, partnerUuid, saleIds(rows));
        if (!shares) return null;
        const unpaid = unpaidOf(rows, shares).amount;
        return { ...figure, amount: total - unpaid, unpaidAmount: unpaid };
    }

    register(source: RebateFactSource): void {
        this.source = source;
    }

    // Scopes can be saved only where commercial-scope runs, and it registers here.
    registerFilter(provider: RebateTurnoverFilterProvider): void {
        this.filters = provider;
    }

    async copyScopes(ctx: RequestContext, fromUuid: string, toUuid: string): Promise<void> {
        await this.filters?.copy?.(ctx, fromUuid, toUuid);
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
        return this.cutFilter(ctx, owner, partnerUuid);
    }

    private async cutFilter(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | 'outside' | null | undefined> {
        const filter = this.filters
            ? await this.filters.filter(ctx, owner, partnerUuid)
            : undefined;
        if (filter === null || filter === 'outside' || owner.kind !== 'agreement') return filter;
        const countedUntil = await this.cuts?.(ctx, owner.uuid);
        if (!countedUntil || Object.keys(countedUntil).length === 0) return filter;
        return { counterpartyIds: null, include: [], exclude: [], ...filter, countedUntil };
    }

    // The owner is required so that no reader counts the whole turnover by omission.
    // With `paidOnly` only the paid share of every sale counts and `unpaidAmount` says what was left out; null is unknown.
    async turnover(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
        owner: RebateScopeOwner,
        paidOnly = false,
    ): Promise<(RebateTurnover & { unpaidAmount?: number }) | null> {
        const scoped = await this.scoped(ctx, owner, partnerUuid);
        if (!scoped) return null;
        const turnover = await scoped.source.turnover(
            ctx,
            partnerUuid,
            currency,
            from,
            to,
            scoped.filter,
        );
        if (!turnover || !paidOnly || !this.payments?.available) return turnover;
        const rows = await this.lines?.lines(ctx, owner, { partnerUuid, currency, from, to });
        const shares = rows && (await this.payments.paidShares(ctx, partnerUuid, saleIds(rows)));
        if (!rows || !shares) return null;
        const unpaid = unpaidOf(rows, shares).amount;
        return { ...turnover, amount: turnover.amount - unpaid, unpaidAmount: unpaid };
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
        const filter = await this.cutFilter(ctx, owner, partnerUuid);
        if (filter === null || filter === 'outside') return null;
        return { source: this.source, filter };
    }
}
