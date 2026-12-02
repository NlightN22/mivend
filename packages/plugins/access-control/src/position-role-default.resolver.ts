import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';

import { CustomPermission } from './custom-permission';
import {
    PositionRoleDefaultService,
    PositionRoleRuleInput,
    PositionRoleRuleRow,
    PositionRoleSuggestion,
} from './position-role-default.service';
import { PositionRoleProposal } from './position-role-proposal';

@Resolver()
export class PositionRoleDefaultResolver {
    constructor(private service: PositionRoleDefaultService) {}

    @Query()
    @Allow(CustomPermission.ManageAccessControl.Permission)
    async positionRoleRules(@Ctx() ctx: RequestContext): Promise<PositionRoleRuleRow[]> {
        return this.service.overview(ctx);
    }

    @Query()
    @Allow(CustomPermission.ManageAccessControl.Permission)
    async positionRoleProposal(@Ctx() ctx: RequestContext): Promise<PositionRoleProposal> {
        return this.service.proposal(ctx);
    }

    @Query()
    @Allow(CustomPermission.ManageAccessControl.Permission)
    async positionRoleSuggestionForName(
        @Ctx() ctx: RequestContext,
        @Args() args: { name: string },
    ): Promise<PositionRoleSuggestion> {
        return this.service.suggestForName(ctx, args.name);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageAccessControl.Permission)
    async setPositionRoleRule(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: PositionRoleRuleInput },
    ): Promise<boolean> {
        await this.service.save(ctx, args.input);
        return true;
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageAccessControl.Permission)
    async deletePositionRoleRule(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: string },
    ): Promise<boolean> {
        await this.service.remove(ctx, args.id);
        return true;
    }
}
