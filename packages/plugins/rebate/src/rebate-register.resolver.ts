import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import {
    AccessScopeService,
    CustomPermission,
    ownershipOwnerIds,
} from '@mivend/plugin-access-control';

import type { RegisterListInput } from './rebate-register-query';
import { RebateRegisterService, type RegisterPage } from './rebate-register.service';
import { assertSeesPartners } from './rebate-identity';
import { RebateVisibilityService } from './rebate-visibility.service';

const READ = CustomPermission.ReadRebate.Permission;

@Resolver()
export class RebateRegisterResolver {
    constructor(
        private readonly register: RebateRegisterService,
        private readonly accessScope: AccessScopeService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(READ)
    async rebateAgreements(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: RegisterListInput },
    ): Promise<RegisterPage<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        const owners = await this.visibility.narrow(
            ctx,
            await ownershipOwnerIds(this.accessScope, ctx, args.options?.ownership),
        );
        return this.register.agreements(ctx, args.options, owners);
    }

    @Query()
    @Allow(READ)
    async rebateSettlementsRegister(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: RegisterListInput },
    ): Promise<RegisterPage<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        const owners = await this.visibility.narrow(
            ctx,
            await ownershipOwnerIds(this.accessScope, ctx, args.options?.ownership),
        );
        return this.register.settlements(ctx, args.options, owners);
    }

    @Query()
    @Allow(READ)
    async rebateSettlement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        assertSeesPartners(ctx);
        await this.visibility.assertSettlement(ctx, args.uuid);
        return this.register.settlement(ctx, args.uuid);
    }
}
