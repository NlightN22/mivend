import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { RegisterListInput } from './rebate-register-query';
import { RebateRegisterService, type RegisterPage } from './rebate-register.service';

const READ = CustomPermission.ReadRebate.Permission;

@Resolver()
export class RebateRegisterResolver {
    constructor(private readonly register: RebateRegisterService) {}

    @Query()
    @Allow(READ)
    rebateAgreements(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: RegisterListInput },
    ): Promise<RegisterPage<Record<string, unknown>>> {
        return this.register.agreements(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    rebateSettlementsRegister(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: RegisterListInput },
    ): Promise<RegisterPage<Record<string, unknown>>> {
        return this.register.settlements(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    rebateSettlement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Record<string, unknown> | null> {
        return this.register.settlement(ctx, args.uuid);
    }
}
