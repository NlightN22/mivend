import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import {
    Allow,
    Ctx,
    ID,
    RequestContext,
    Transaction,
    TransactionalConnection,
} from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { SalesPlanRangeDismissService } from './sales-plan-range-dismiss.service';
import {
    SalesPlanRangeSuggestionService,
    type RangeSuggestion,
} from './sales-plan-range-suggestion.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlan } from './entities/sales-plan.entity';

const READ = CustomPermission.ReadSalesPlans.Permission;
const SUBMIT = CustomPermission.SubmitSalesPlans.Permission;

@Resolver()
export class SalesPlanRangeResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: SalesPlanReadService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly dismissals: SalesPlanRangeDismissService,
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
            canDismiss: boolean;
        }>
    > {
        const plan = await this.read.plan(ctx, Number(args.planId), false);
        if (!plan) return [];
        const entity = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: Number(args.planId) });
        const pending = await this.acks.pending(ctx, entity);
        const canDismiss =
            pending.length > 0 &&
            ctx.userHasPermissions([SUBMIT]) &&
            (await this.dismissals.mayDismiss(ctx, entity));
        return pending.map(change => ({
            id: change.uuid,
            productTerritoryId: String(change.productTerritoryId),
            productTerritoryName: change.productTerritoryName,
            effectiveFrom: change.effectiveFrom,
            recordedAt: change.recordedAt,
            customers: change.customers,
            products: change.products,
            canDismiss,
        }));
    }

    @Mutation()
    @Transaction()
    @Allow(SUBMIT)
    async dismissSalesPlanRangeChange(
        @Ctx() ctx: RequestContext,
        // The change uuid is a String argument: an ID argument is decoded as a numeric entity id.
        @Args() args: { planId: ID; changeUuid: string; comment: string },
    ): Promise<boolean> {
        await this.dismissals.dismiss(ctx, Number(args.planId), args.changeUuid, args.comment);
        return true;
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
