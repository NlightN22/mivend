export interface RebateTurnover {
    // Shipped sales net of returns without VAT, minor units, for the whole interval.
    amount: number;
    dataDate: Date;
}

// An unavailable or stale fact is null: unknown, never zero.
export abstract class RebateFactSource {
    abstract turnover(
        ctx: import('@vendure/core').RequestContext,
        partnerUuid: string,
        from: string,
        to: string,
    ): Promise<RebateTurnover | null>;
}

export class UnavailableRebateFactSource extends RebateFactSource {
    async turnover(): Promise<RebateTurnover | null> {
        return null;
    }
}
