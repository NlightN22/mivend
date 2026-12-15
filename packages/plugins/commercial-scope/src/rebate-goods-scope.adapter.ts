import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    RebateGoodsScopePort,
    type PartnerScopeVerdict,
    type RebateGoodsScopeEvaluator,
} from '@mivend/plugin-rebate';

import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';

// Answers the floor whether a product is inside the goods scope of a rebate document; a failure to decide is unknown, never a match.
@Injectable()
export class RebateGoodsScopeAdapter implements RebateGoodsScopeEvaluator, OnApplicationBootstrap {
    constructor(
        private readonly scopes: ScopeSavedEvaluationService,
        private readonly port: RebateGoodsScopePort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async evaluateProducts(
        ctx: RequestContext,
        scopeUuid: string,
        productIds: number[],
    ): Promise<Map<number, PartnerScopeVerdict>> {
        const answer = await this.scopes.evaluate(ctx, scopeUuid, productIds);
        const verdicts = new Map<number, PartnerScopeVerdict>();
        for (const s of answer.subjects) {
            verdicts.set(
                s.subjectId,
                s.result === 'matched' || s.result === 'not_matched' ? s.result : 'unknown',
            );
        }
        return verdicts;
    }
}
