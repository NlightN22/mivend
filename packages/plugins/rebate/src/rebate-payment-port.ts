import type { RequestContext } from '@vendure/core';

import type { RebateFactPort } from './rebate-fact-source';

export interface RebatePaymentSource {
    // Paid fraction 0..1 of each sale document by the ledger (oldest debt closed first); a document without an entry is absent.
    paidShares(
        ctx: RequestContext,
        partnerUuid: string,
        documentIds: string[],
    ): Promise<Map<string, number> | null>;
    // Overdue debt of the partner in the currency, minor units; null is unknown.
    overdueDebt(ctx: RequestContext, partnerUuid: string, currency: string): Promise<number | null>;
}

// The settlement ledger registers itself here; without one every sale counts as paid and no debt holds a bonus.
export class RebatePaymentPort {
    private source: RebatePaymentSource | null = null;

    constructor(facts: RebateFactPort) {
        facts.usePayments(this);
    }

    register(source: RebatePaymentSource): void {
        this.source = source;
    }

    get available(): boolean {
        return this.source !== null;
    }

    paidShares(
        ctx: RequestContext,
        partnerUuid: string,
        documentIds: string[],
    ): Promise<Map<string, number> | null> {
        return this.source
            ? this.source.paidShares(ctx, partnerUuid, documentIds)
            : Promise.resolve(null);
    }

    async overdueDebt(
        ctx: RequestContext,
        partnerUuid: string,
        currency: string,
    ): Promise<number | null> {
        return this.source ? this.source.overdueDebt(ctx, partnerUuid, currency) : 0;
    }
}
