import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { toRuleInputs, type ProductListItemDto, type RuleInputArgs } from 'shared';

import type { SalesSliceSetRule } from './entities/sales-slice-set-rule.entity';
import type { SliceRuleDates } from './slice-rule-dates';
import { SliceRuleService, type SliceRulePreviewDto } from './slice-rule.service';

const READ = CustomPermission.ReadSalesPlans.Permission;
const MANAGE = CustomPermission.ManageSalesPlanKpis.Permission;

type DraftArgs = { setId: ID; rules: RuleInputArgs[]; validFrom?: string };
type PageArgs = { search?: string; skip?: number; take?: number };
type ProductPage = { items: ProductListItemDto[]; totalItems: number };

// Product rules of product slice sets: read by every plan reader, drafted and changed by the KPI owner only.
@Resolver()
export class SalesPlanningSliceRuleResolver {
    constructor(private readonly rules: SliceRuleService) {}

    @Query()
    @Allow(READ)
    salesSliceRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { setId: ID; includeClosed?: boolean },
    ): Promise<SalesSliceSetRule[]> {
        return this.rules.list(ctx, Number(args.setId), args.includeClosed === true);
    }

    @Query()
    @Allow(READ)
    salesSliceProducts(
        @Ctx() ctx: RequestContext,
        @Args() args: { setId: ID } & PageArgs,
    ): Promise<ProductPage> {
        return this.rules.products(ctx, Number(args.setId), args);
    }

    @Query()
    @Allow(MANAGE)
    salesSliceRuleDates(
        @Ctx() ctx: RequestContext,
        @Args() args: { setId: ID },
    ): Promise<SliceRuleDates> {
        return this.rules.dates(ctx, Number(args.setId));
    }

    @Query()
    @Allow(MANAGE)
    previewSalesSliceRules(
        @Ctx() ctx: RequestContext,
        @Args() args: DraftArgs,
    ): Promise<SliceRulePreviewDto> {
        return this.rules.preview(
            ctx,
            Number(args.setId),
            toRuleInputs(args.rules),
            args.validFrom,
        );
    }

    @Query()
    @Allow(MANAGE)
    previewSalesSliceProductList(
        @Ctx() ctx: RequestContext,
        @Args() args: DraftArgs & PageArgs,
    ): Promise<ProductPage> {
        return this.rules.previewList(ctx, Number(args.setId), toRuleInputs(args.rules), args);
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setSalesSliceRules(
        @Ctx() ctx: RequestContext,
        @Args() args: DraftArgs,
    ): Promise<SalesSliceSetRule[]> {
        return this.rules.set(ctx, Number(args.setId), toRuleInputs(args.rules), args.validFrom);
    }
}
