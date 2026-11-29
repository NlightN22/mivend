import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    ExternalApprovalListService,
    type ExternalApprovalListItem,
    type ExternalApprovalListOptions,
} from './external-approval-list.service';

@Resolver()
export class ExternalApprovalListResolver {
    constructor(private readonly list: ExternalApprovalListService) {}

    @Query()
    @Allow(Permission.ReadOrder, CustomPermission.ReadSalesPlans.Permission)
    async externalApprovals(
        @Ctx() ctx: RequestContext,
        @Args('options') options?: ExternalApprovalListOptions,
    ): Promise<{ items: ExternalApprovalListItem[]; totalItems: number }> {
        return this.list.list(ctx, options);
    }
}
