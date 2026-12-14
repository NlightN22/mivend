import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    RebateScopePort,
    type PartnerScopeVerdict,
    type RebateScopeEvaluator,
} from '@mivend/plugin-rebate';
import { ctxQuery } from 'shared';

import { ScopePreviewService } from './scope-preview.service';
import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';
import { loadScopeByUuid } from './scope-store';

// Answers the rebate program whether a partner is inside the saved scope; a failure to decide is unknown, never a match.
@Injectable()
export class RebateScopeAdapter implements RebateScopeEvaluator, OnApplicationBootstrap {
    constructor(
        private readonly scopes: ScopeSavedEvaluationService,
        private readonly port: RebateScopePort,
        private readonly previews: ScopePreviewService,
        private readonly connection: TransactionalConnection,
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

    // A stale slice leaves partners out of the count, so the figure is unknown; a huge audience is capped.
    async countPartners(ctx: RequestContext, scopeUuid: string): Promise<number | null> {
        const scope = await loadScopeByUuid(this.connection, ctx, scopeUuid);
        if (!scope) return null;
        if (scope.mode === 'frozen') {
            const [{ n }] = await ctxQuery<Array<{ n: number }>>(
                this.connection,
                ctx,
                `SELECT count(*)::int AS n FROM scope_frozen_member WHERE "scopeId" = $1`,
                [scope.id],
            );
            return n;
        }
        const preview = await this.previews.preview(ctx, scope.subjectType, scope.tree);
        return preview.staleSlices.length > 0 ? null : preview.total;
    }
}
