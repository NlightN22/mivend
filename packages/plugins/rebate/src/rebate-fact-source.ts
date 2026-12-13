import type { RequestContext } from '@vendure/core';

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
    ): Promise<RebateTurnover | null>;
}

// The analytics adapter registers itself here; without one every fact is unknown, never zero.
export class RebateFactPort implements RebateFactSource {
    private source: RebateFactSource | null = null;

    register(source: RebateFactSource): void {
        this.source = source;
    }

    async turnover(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
        from: string,
        to: string,
    ): Promise<RebateTurnover | null> {
        return this.source ? this.source.turnover(ctx, partnerUuid, currency, from, to) : null;
    }
}
