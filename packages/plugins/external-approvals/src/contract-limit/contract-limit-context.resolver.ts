import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { LimitChangeContext } from './contract-limit-context';
import { ContractLimitContextService } from './contract-limit-context.service';

@Resolver()
export class ContractLimitContextResolver {
    constructor(private readonly context: ContractLimitContextService) {}

    @Query()
    @Allow(CustomPermission.ManageContracts.Permission)
    async contractLimitChangeContext(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId: string },
    ): Promise<LimitChangeContext> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission])) {
            throw new ForbiddenError();
        }
        return this.context.forContract(ctx, args.contractId);
    }
}
