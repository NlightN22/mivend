import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    ContractDefectListService,
    type ContractDefectArgs,
    type ContractDefectDto,
} from './contract-defect-list.service';

@Resolver()
export class ContractDefectResolver {
    constructor(private readonly defects: ContractDefectListService) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    contractDefectRules(): Array<{ code: string; labelKey: string }> {
        return this.defects.rules();
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    contractDefects(
        @Ctx() ctx: RequestContext,
        @Args() args: ContractDefectArgs,
    ): Promise<{ items: ContractDefectDto[]; totalItems: number }> {
        return this.defects.list(ctx, args);
    }
}
