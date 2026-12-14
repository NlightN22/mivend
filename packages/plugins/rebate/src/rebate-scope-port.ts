import type { RequestContext } from '@vendure/core';

export type PartnerScopeVerdict = 'matched' | 'not_matched' | 'unknown';

export interface RebateScopeEvaluator {
    evaluatePartner(
        ctx: RequestContext,
        scopeUuid: string,
        partnerId: number,
    ): Promise<PartnerScopeVerdict>;
    // Partners the saved rules select now; null when it cannot be known.
    countPartners(ctx: RequestContext, scopeUuid: string): Promise<number | null>;
}

// The applicability scope plugin registers itself here; without one every verdict is unknown, so nobody joins.
export class RebateScopePort implements RebateScopeEvaluator {
    private evaluator: RebateScopeEvaluator | null = null;

    register(evaluator: RebateScopeEvaluator): void {
        this.evaluator = evaluator;
    }

    async evaluatePartner(
        ctx: RequestContext,
        scopeUuid: string,
        partnerId: number,
    ): Promise<PartnerScopeVerdict> {
        return this.evaluator
            ? this.evaluator.evaluatePartner(ctx, scopeUuid, partnerId)
            : 'unknown';
    }

    async countPartners(ctx: RequestContext, scopeUuid: string): Promise<number | null> {
        return this.evaluator ? this.evaluator.countPartners(ctx, scopeUuid) : null;
    }
}
