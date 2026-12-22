import { Inject } from '@nestjs/common';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext } from '@vendure/core';
import {
    AccessScopeService,
    CustomPermission,
    ownershipOwnerIds,
    seesPartners,
} from '@mivend/plugin-access-control';
import { RebateVisibilityService, type PartnerReach } from '@mivend/plugin-rebate';

import {
    RebateErpReconciliationService,
    type RebateErpAnomalyRow,
    type RebateErpSummary,
} from './rebate-erp-reconciliation.service';
import { UNANSWERED_DAYS_DEFAULT } from './rebate-erp-reconciliation';
import { ERP_INTEGRATION_PLUGIN_OPTIONS } from './types';
import type { ErpIntegrationPluginOptions } from './types';

interface Options {
    periodFrom?: string | null;
    periodTo?: string | null;
    ownership?: string | null;
    anomaly?: string | null;
    take?: number | null;
    skip?: number | null;
}

// The same right and the same hierarchy visibility as the settlements registry; no right of its own.
@Resolver()
export class RebateErpReconciliationResolver {
    constructor(
        private readonly reads: RebateErpReconciliationService,
        private readonly accessScope: AccessScopeService,
        private readonly visibility: RebateVisibilityService,
        @Inject(ERP_INTEGRATION_PLUGIN_OPTIONS)
        private readonly options: ErpIntegrationPluginOptions,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadRebate.Permission)
    async rebateErpSummary(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: Options },
    ): Promise<RebateErpSummary> {
        return this.reads.summary(ctx, await this.scope(ctx, args.options), this.days());
    }

    @Query()
    @Allow(CustomPermission.ReadRebate.Permission)
    async rebateErpAnomalies(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: Options },
    ): Promise<{ items: RebateErpAnomalyRow[]; totalItems: number }> {
        const scope = await this.scope(ctx, args.options);
        return this.reads.anomalies(ctx, { ...args.options, ...scope }, this.days());
    }

    private days(): number {
        return this.options.rebateErpUnansweredDays ?? UNANSWERED_DAYS_DEFAULT;
    }

    private async scope(
        ctx: RequestContext,
        options: Options | undefined,
    ): Promise<{
        ownerIds: string[] | null;
        linked?: PartnerReach['linked'];
        periodFrom?: string | null;
        periodTo?: string | null;
    }> {
        if (!seesPartners(ctx)) throw new ForbiddenError();
        const reach = await this.visibility.narrow(
            ctx,
            await ownershipOwnerIds(this.accessScope, ctx, options?.ownership),
        );
        return {
            ownerIds: reach.owners,
            linked: reach.linked,
            periodFrom: options?.periodFrom,
            periodTo: options?.periodTo,
        };
    }
}
