import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import type { DismissedChange } from './entities/sales-plan-range-dismissal.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanNamesService } from './sales-plan-names.service';
import { SalesPlanRangeDismissService } from './sales-plan-range-dismiss.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanTransferReviewService } from './sales-plan-transfer-review.service';

const READ = CustomPermission.ReadSalesPlans.Permission;
const SUBMIT = CustomPermission.SubmitSalesPlans.Permission;

interface TransferChangeDto extends DismissedChange {
    id: string;
    canDismiss: boolean;
}

interface DismissedChangeDto extends DismissedChange {
    id: string;
    comment: string;
    dismissedByName: string | null;
    dismissedAt: Date;
}

@Resolver()
export class SalesPlanChangeResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: SalesPlanReadService,
        private readonly names: SalesPlanNamesService,
        private readonly dismissals: SalesPlanRangeDismissService,
        private readonly transfers: SalesPlanTransferReviewService,
    ) {}

    @Query()
    @Allow(READ)
    async salesPlanTransferChanges(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID },
    ): Promise<TransferChangeDto[]> {
        const planId = Number(args.planId);
        if (!(await this.read.plan(ctx, planId, false))) return [];
        const pending = await this.transfers.pending(ctx, planId);
        if (pending.length === 0) return [];
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: planId });
        const canDismiss =
            ctx.userHasPermissions([SUBMIT]) && (await this.dismissals.mayDismiss(ctx, plan));
        return pending.map(change => ({
            id: change.uuid,
            kind: change.transfer === 'in' ? 'transferIn' : 'transferOut',
            territoryName: change.productTerritoryName,
            effectiveFrom: change.effectiveFrom,
            customers: change.customers,
            products: change.products,
            canDismiss,
        }));
    }

    @Query()
    @Allow(READ)
    async salesPlanDismissedChanges(
        @Ctx() ctx: RequestContext,
        @Args() args: { planId: ID },
    ): Promise<DismissedChangeDto[]> {
        const planId = Number(args.planId);
        if (!(await this.read.plan(ctx, planId, false))) return [];
        const rows = await this.dismissals.list(ctx, planId);
        const names = await this.names.administratorsById(
            ctx,
            rows.map(row => row.dismissedByAdministratorId),
        );
        return rows.map(row => ({
            ...row.change,
            id: row.changeUuid,
            comment: row.comment,
            dismissedByName: names.get(row.dismissedByAdministratorId) ?? null,
            dismissedAt: row.createdAt,
        }));
    }
}
