import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    ContractRegisterService,
    type RegisterContractPage,
    type RegisterListOptions,
} from './contract-register.service';

@Resolver()
export class ContractRegisterResolver {
    constructor(private readonly register: ContractRegisterService) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    contractsRegister(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: RegisterListOptions },
    ): Promise<RegisterContractPage> {
        return this.register.list(ctx, args.options ?? {});
    }
}
