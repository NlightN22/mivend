import { Args, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { CtxLoader } from 'shared';

import type { BrandCommitmentSummary } from './commitment-brand-rollup';
import { CommitmentBrandSummaryService } from './commitment-brand-summary.service';
import {
    CommitmentFactStore,
    type CommitmentCutoffView,
    type CommitmentFactView,
} from './commitment-fact.store';
import {
    CommitmentShortfallSummaryService,
    type CommitmentShortfallSummary,
} from './commitment-shortfall-summary.service';

@Resolver('ContractCommitment')
export class CommitmentFulfilmentResolver {
    private facts = new CtxLoader<CommitmentFactView | null>(async (ctx, keys) => {
        const found = await this.store.findViews(ctx, keys.map(Number));
        const byId = new Map(found.map(row => [String(row.commitmentId), row]));
        return keys.map(key => byId.get(key) ?? null);
    });

    private cutoffRows = new CtxLoader<CommitmentCutoffView[]>(async (ctx, keys) => {
        const found = await this.store.findCutoffs(ctx, keys.map(Number));
        return keys.map(key => found.filter(row => String(row.commitmentId) === key));
    });

    constructor(
        private readonly store: CommitmentFactStore,
        private readonly summaries: CommitmentShortfallSummaryService,
        private readonly brands: CommitmentBrandSummaryService,
    ) {}

    // @Allow does not gate a @ResolveField, so the right is checked in the body.
    @ResolveField()
    fulfilment(
        @Ctx() ctx: RequestContext,
        @Parent() commitment: { id: string | number },
    ): Promise<CommitmentFactView | null> {
        assertCanRead(ctx);
        return this.facts.load(ctx, commitment.id);
    }

    @ResolveField()
    cutoffs(
        @Ctx() ctx: RequestContext,
        @Parent() commitment: { id: string | number },
    ): Promise<CommitmentCutoffView[]> {
        assertCanRead(ctx);
        return this.cutoffRows.load(ctx, commitment.id);
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    commitmentShortfallSummary(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyIds: string[] },
    ): Promise<CommitmentShortfallSummary[]> {
        return this.summaries.summarize(ctx, args.counterpartyIds);
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    counterpartyBrandCommitments(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string },
    ): Promise<BrandCommitmentSummary[]> {
        return this.brands.summarize(ctx, args.counterpartyId);
    }
}

function assertCanRead(ctx: RequestContext): void {
    if (!ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission])) {
        throw new ForbiddenError();
    }
}
