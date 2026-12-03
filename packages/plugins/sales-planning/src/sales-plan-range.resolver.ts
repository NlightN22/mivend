import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import {
    SalesPlanRangeSuggestionService,
    type RangeSuggestion,
} from './sales-plan-range-suggestion.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlan } from './entities/sales-plan.entity';

const READ = CustomPermission.ReadSalesPlans.Permission;

@Resolver()
export class SalesPlanRangeResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: SalesPlanReadService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly suggestions: SalesPlanRangeSuggestionService,
    ) {}

    @Query()
    @Allow(READ)
    async salesPlanRangeChanges(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID },
    ): Promise<
        Array<{
            id: string;
            productTerritoryId: string;
            productTerritoryName: string;
            effectiveFrom: string;
            recordedAt: Date;
            customers: number;
            products: number;
        }>
    > {
        const plan = await this.read.plan(ctx, Number(args.planId), false);
        if (!plan) return [];
        const entity = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: Number(args.planId) });
        const pending = await this.acks.pending(ctx, entity);
        return pending.map(change => ({
            id: change.uuid,
            productTerritoryId: String(change.productTerritoryId),
            productTerritoryName: change.productTerritoryName,
            effectiveFrom: change.effectiveFrom,
            recordedAt: change.recordedAt,
            customers: change.customers,
            products: change.products,
        }));
    }

    @Query()
    @Allow(READ)
    salesPlanRangeSuggestions(
        @Ctx() ctx: RequestContext,
        @Args() args: { versionId: ID },
    ): Promise<RangeSuggestion[]> {
        return this.suggestions.suggest(
            ctx,
            Number(args.versionId),
            ctx.userHasPermissions([CustomPermission.ReadAnalytics.Permission]),
        );
    }
}
