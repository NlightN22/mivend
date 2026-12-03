import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import {
    ControlRulesService,
    type ProductControlPreviewDto,
    type ProductControlRuleDto,
} from './product/control-rules.service';
import {
    ControlUncoveredService,
    type ControlSummaryDto,
    type UncoveredCustomerDto,
} from './product/control-uncovered.service';
import type { ProductListItemDto } from './product/product-list-preview.service';
import { toRuleInputs, type RuleInputArgs } from './product/product-rule-args';

const READ = CustomPermission.ReadTerritories.Permission;
const MANAGE = CustomPermission.ManageSalesChannels.Permission;

interface PageArgs {
    search?: string;
    skip?: number;
    take?: number;
}

@Resolver()
export class TerritoryProductControlResolver {
    constructor(
        private readonly rules: ControlRulesService,
        private readonly uncovered: ControlUncoveredService,
    ) {}

    @Query()
    @Allow(READ)
    productControlRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { channelId: ID; includeClosed?: boolean },
    ): Promise<ProductControlRuleDto[]> {
        return this.rules.list(ctx, entityId(args.channelId), args.includeClosed === true);
    }

    @Query()
    @Allow(MANAGE)
    previewProductControlRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { channelId: ID; rules: RuleInputArgs[]; validFrom?: string },
    ): Promise<ProductControlPreviewDto> {
        return this.rules.preview(
            ctx,
            entityId(args.channelId),
            toRuleInputs(args.rules),
            args.validFrom,
        );
    }

    @Query()
    @Allow(MANAGE)
    previewProductControlList(
        @Ctx() ctx: RequestContext,
        @Args() args: PageArgs & { channelId: ID; rules: RuleInputArgs[]; validFrom?: string },
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        return this.rules.previewList(
            ctx,
            entityId(args.channelId),
            toRuleInputs(args.rules),
            args,
        );
    }

    @Query()
    @Allow(READ)
    productControlSummary(@Ctx() ctx: RequestContext): Promise<ControlSummaryDto> {
        return this.uncovered.summary(ctx);
    }

    @Query()
    @Allow(READ)
    productUncoveredCustomers(
        @Ctx() ctx: RequestContext,
        @Args() args: PageArgs & { channelId?: ID },
    ): Promise<{ items: UncoveredCustomerDto[]; totalItems: number }> {
        return this.uncovered.customers(ctx, {
            ...args,
            channelId: args.channelId ? entityId(args.channelId) : null,
        });
    }

    @Query()
    @Allow(READ)
    productUncoveredProducts(
        @Ctx() ctx: RequestContext,
        @Args() args: PageArgs & { counterpartyId: ID; channelId: ID },
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        return this.uncovered.products(ctx, {
            ...args,
            counterpartyId: entityId(args.counterpartyId),
            channelId: entityId(args.channelId),
        });
    }

    @Mutation()
    @Transaction()
    @Allow(MANAGE)
    setProductControlRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { channelId: ID; rules: RuleInputArgs[]; validFrom?: string },
    ): Promise<ProductControlRuleDto[]> {
        return this.rules.set(
            ctx,
            entityId(args.channelId),
            toRuleInputs(args.rules),
            args.validFrom,
        );
    }
}
