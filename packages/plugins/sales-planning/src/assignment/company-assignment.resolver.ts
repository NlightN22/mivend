import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CompanyAssignmentService, type AssignmentRowDto } from './company-assignment.service';

interface AssignmentArgs {
    versionId: string;
    items: Array<{ territoryId: string; metric: string; amount: number }>;
}

@Resolver()
export class CompanyAssignmentResolver {
    constructor(private readonly assignments: CompanyAssignmentService) {}

    @Query()
    @Allow(CustomPermission.ReadSalesPlans.Permission)
    salesPlanCompanyAssignments(
        @Ctx() ctx: RequestContext,
        @Args() args: { month: string; versionId?: string | null },
    ): Promise<AssignmentRowDto[]> {
        return this.assignments.read(
            ctx,
            args.month,
            args.versionId ? Number(args.versionId) : null,
        );
    }

    @Mutation()
    @Allow(CustomPermission.EditSalesPlans.Permission)
    setSalesPlanCompanyAssignments(
        @Ctx() ctx: RequestContext,
        @Args() args: AssignmentArgs,
    ): Promise<AssignmentRowDto[]> {
        return this.assignments.replace(
            ctx,
            Number(args.versionId),
            args.items.map(i => ({ ...i, territoryId: Number(i.territoryId) })),
        );
    }
}
