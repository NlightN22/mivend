import type { RequestContext } from '@vendure/core';

import type { PartnerScopeVerdict } from './rebate-scope-port';

export interface RebateGoodsScopeEvaluator {
    evaluateProducts(
        ctx: RequestContext,
        scopeUuid: string,
        productIds: number[],
    ): Promise<Map<number, PartnerScopeVerdict>>;
}

// The applicability scope plugin registers itself here; without one every verdict is unknown, so the floor check fails closed.
export class RebateGoodsScopePort implements RebateGoodsScopeEvaluator {
    private evaluator: RebateGoodsScopeEvaluator | null = null;

    register(evaluator: RebateGoodsScopeEvaluator): void {
        this.evaluator = evaluator;
    }

    async evaluateProducts(
        ctx: RequestContext,
        scopeUuid: string,
        productIds: number[],
    ): Promise<Map<number, PartnerScopeVerdict>> {
        if (this.evaluator) return this.evaluator.evaluateProducts(ctx, scopeUuid, productIds);
        return new Map(productIds.map(id => [id, 'unknown' as const]));
    }
}
