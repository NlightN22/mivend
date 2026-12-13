import type { RequestContext } from '@vendure/core';

export type PartnerScopeVerdict = 'matched' | 'not_matched' | 'unknown';

export interface RebateScopeEvaluator {
    evaluatePartner(
        ctx: RequestContext,
        scopeUuid: string,
        partnerId: number,
    ): Promise<PartnerScopeVerdict>;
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
}
