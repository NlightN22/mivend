import { Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ApprovalHealthService } from './approval-health.service';
import type { ApprovalHealth } from './approval-health-shaping';

@Resolver()
export class ApprovalHealthResolver {
    constructor(private readonly health: ApprovalHealthService) {}

    @Query()
    @Allow(
        CustomPermission.ManageErpIntegration.Permission,
        CustomPermission.ReadExchangeHealth.Permission,
    )
    async externalApprovalHealth(@Ctx() ctx: RequestContext): Promise<ApprovalHealth> {
        return this.health.getHealth(ctx);
    }
}
