import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { ExchangeAttentionRuleRow } from './entities/exchange-attention-rule.entity';
import { ExchangeAttentionRuleService } from './exchange-attention-rule.service';

@Resolver()
export class ExchangeAttentionRuleResolver {
    constructor(private readonly rules: ExchangeAttentionRuleService) {}

    @Query()
    @Allow(
        CustomPermission.ManageErpIntegration.Permission,
        CustomPermission.ReadExchangeHealth.Permission,
    )
    async exchangeAttentionRules(@Ctx() ctx: RequestContext): Promise<ExchangeAttentionRuleRow[]> {
        return this.rules.list(ctx);
    }

    @Mutation()
    @Allow(CustomPermission.ManageErpIntegration.Permission)
    async setExchangeAttentionRule(
        @Ctx() ctx: RequestContext,
        @Args() args: { code: string; value: number },
    ): Promise<ExchangeAttentionRuleRow> {
        return this.rules.set(ctx, args.code, args.value);
    }
}
