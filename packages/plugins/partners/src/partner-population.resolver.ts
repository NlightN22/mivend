import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    PartnerPopulationApplyService,
    type PopulationApplyResult,
} from './partner-population-apply.service';
import {
    PartnerPopulationRollbackService,
    type PopulationRollbackResult,
} from './partner-population-rollback.service';

const MANAGE = CustomPermission.ManagePartnerStructure.Permission;

// No @Transaction: each component or partner commits on its own so a partial run keeps what it wrote.
@Resolver()
export class PartnerPopulationResolver {
    constructor(
        private readonly apply: PartnerPopulationApplyService,
        private readonly rollbackService: PartnerPopulationRollbackService,
    ) {}

    @Mutation()
    @Allow(MANAGE)
    applyPartnerPopulation(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            groupErpId: string;
            sizeLimit?: number;
            maxComponents: number;
            confirmPartners: number;
        },
    ): Promise<PopulationApplyResult> {
        return this.apply.apply(ctx, args);
    }

    @Mutation()
    @Allow(MANAGE)
    rollbackPartnerPopulation(
        @Ctx() ctx: RequestContext,
        @Args() args: { maxPartners: number },
    ): Promise<PopulationRollbackResult> {
        return this.rollbackService.rollback(ctx, args.maxPartners);
    }
}
