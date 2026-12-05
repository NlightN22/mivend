import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import {
    SalesPlanRangeDismissal,
    type DismissedChange,
} from './entities/sales-plan-range-dismissal.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { lineAccess } from './line-scope';
import { dismissalComment, RangeChangeNotPendingError } from './range-change-ack.rules';
import { SalesPlanRangeAckService } from './sales-plan-range-ack.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import {
    SalesPlanTransferReviewService,
    type PendingPlanChange,
} from './sales-plan-transfer-review.service';
import { accessOf, SalesPlanScopeService, type PlanScope } from './sales-plan-scope.service';
import { planLockKey } from './sales-plan.service';
import { PLAN_LINE_CEILING } from './types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const LIST_CEILING = 1_000;

// Whoever may submit a revision of the whole plan may also say that a range change or a transfer does not call for one.
@Injectable()
export class SalesPlanRangeDismissService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
        private readonly acks: SalesPlanRangeAckService,
        private readonly transfers: SalesPlanTransferReviewService,
    ) {}

    // Newest first; the caller checks that the plan is visible.
    list(ctx: RequestContext, planId: number): Promise<SalesPlanRangeDismissal[]> {
        return findBounded(
            this.connection.getRepository(ctx, SalesPlanRangeDismissal),
            { where: { planId }, order: { createdAt: 'DESC', id: 'DESC' } },
            LIST_CEILING,
        );
    }

    async mayDismiss(ctx: RequestContext, plan: SalesPlan): Promise<boolean> {
        return this.answersFor(ctx, await this.scopes.resolve(ctx), plan);
    }

    // Under the plan lock, so it and a revision submit see each other; a repeat keeps the first answer.
    async dismiss(
        ctx: RequestContext,
        planId: number,
        changeUuid: string,
        comment: string,
    ): Promise<void> {
        const text = dismissalComment(comment);
        if (text === null) throw new UserInputError('A comment of 1 to 2000 characters is needed');
        const scope = await this.scopes.resolve(ctx);
        const plan = await this.connection.getRepository(ctx, SalesPlan).findOneBy({ id: planId });
        if (!plan || !(await this.read.isVisible(ctx, scope, planId))) {
            throw new EntityNotFoundError('SalesPlan', String(planId));
        }
        if (!UUID.test(changeUuid)) throw new RangeChangeNotPendingError(changeUuid);
        await withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const current = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: planId });
            if (!(await this.answersFor(txCtx, scope, current))) throw new ForbiddenError();
            const repo = this.connection.getRepository(txCtx, SalesPlanRangeDismissal);
            if (await repo.findOneBy({ planId, changeUuid })) return;
            const answered = await this.pendingChange(txCtx, current, changeUuid);
            if (!answered) throw new RangeChangeNotPendingError(changeUuid);
            await repo.save(
                new SalesPlanRangeDismissal({
                    planId,
                    changeUuid,
                    change: dismissedChange(answered),
                    comment: text,
                    dismissedByAdministratorId: scope.administratorId as string,
                }),
            );
        });
        this.acks.forget(ctx, planId);
    }

    private async pendingChange(
        ctx: RequestContext,
        plan: SalesPlan,
        uuid: string,
    ): Promise<PendingPlanChange | undefined> {
        const transfers = await this.transfers.pending(ctx, plan.id as number);
        return (
            transfers.find(change => change.uuid === uuid) ??
            (await this.acks.fresh(ctx, plan)).find(change => change.uuid === uuid)
        );
    }

    private async answersFor(
        ctx: RequestContext,
        scope: PlanScope,
        plan: SalesPlan,
    ): Promise<boolean> {
        if (!scope.callerErpId || !scope.administratorId) return false;
        const versionId =
            plan.effectiveVersionId ??
            (
                await this.connection.getRepository(ctx, SalesPlanVersion).findOne({
                    where: { planId: plan.id as number },
                    order: { versionNumber: 'DESC' },
                })
            )?.id;
        if (versionId === undefined) return false;
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: Number(versionId) } },
            PLAN_LINE_CEILING,
        );
        const access = lineAccess(lines as never, accessOf(scope, plan));
        const tops = lines.filter(line => line.parentLineId === null);
        return tops.length > 0 && tops.every(line => access.owned.has(line.id as number));
    }
}

const dismissedChange = (change: PendingPlanChange): DismissedChange => ({
    kind: change.transfer ? (change.transfer === 'in' ? 'transferIn' : 'transferOut') : 'range',
    territoryName: change.productTerritoryName,
    effectiveFrom: change.effectiveFrom,
    customers: change.customers,
    products: change.products,
});
