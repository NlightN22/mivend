import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    RebateScopePort,
    type PartnerScopeVerdict,
    type RebateScopeEvaluator,
} from '@mivend/plugin-rebate';

import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';

// Answers the rebate program whether a partner is inside the saved scope; a failure to decide is unknown, never a match.
@Injectable()
export class RebateScopeAdapter implements RebateScopeEvaluator, OnApplicationBootstrap {
    constructor(
        private readonly scopes: ScopeSavedEvaluationService,
        private readonly port: RebateScopePort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async evaluatePartner(
        ctx: RequestContext,
        scopeUuid: string,
        partnerId: number,
    ): Promise<PartnerScopeVerdict> {
        const answer = await this.scopes.evaluate(ctx, scopeUuid, [partnerId], {
            enforceAccess: true,
        });
        const result = answer.subjects[0]?.result;
        return result === 'matched' || result === 'not_matched' ? result : 'unknown';
    }
}
