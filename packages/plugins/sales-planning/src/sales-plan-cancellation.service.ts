import { isCompanyPlan } from './company-plan-rules';
import { planModelKindCode } from './plan-model-kind';
import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { withAggregateLock } from 'shared';

import {
    PLAN_CANCEL_OPEN_REVISION,
    cancelOpenRevision,
    hasOpenVersion,
} from './cancellation-rules';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanCancellation } from './entities/sales-plan-cancellation.entity';
import { readsWholePlan, writesWholePlan } from './line-scope';
import { PlanCancellationRequestPort } from './plan-cancellation-request.port';
import type {
    SalesPlanCancellationDto,
    SalesPlanCancellationStateDto,
} from './sales-plan-api.types';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService, accessOf, type PlanScope } from './sales-plan-scope.service';
import { todayIso } from '@mivend/plugin-territories';
import { planLockKey } from './sales-plan.service';
import { MAX_CANCELLATION_REASON } from './types';

// Asking to cancel the effective version; who decides is the approvals service's business.
@Injectable()
export class SalesPlanCancellationService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
        private readonly numbering: NumberingService,
        private readonly port: PlanCancellationRequestPort,
    ) {}

    async state(
        ctx: RequestContext,
        planId: number,
        maySubmit: boolean,
    ): Promise<SalesPlanCancellationStateDto> {
        const { scope, plan } = await this.visiblePlan(ctx, planId);
        const access = accessOf(scope, plan);
        const [latest] = await this.connection
            .getRepository(ctx, SalesPlanCancellation)
            .find({ where: { planId }, order: { id: 'DESC' }, take: 1 });
        const pending =
            latest?.status === 'pending' && latest.versionId === plan.effectiveVersionId;
        const mayAsk =
            maySubmit &&
            writesWholePlan(access) &&
            !isCompanyPlan(await planModelKindCode(this.connection, ctx, planId)) &&
            plan.effectiveVersionId !== null &&
            !pending &&
            stillRunning(plan);
        const blocked = mayAsk && (await hasOpenVersion(this.connection, ctx, planId));
        return {
            canCancel: mayAsk && !blocked,
            blockedReason: blocked ? PLAN_CANCEL_OPEN_REVISION : null,
            cancellation: latest ? toDto(latest, readsWholePlan(access)) : null,
        };
    }

    // One open request per effective version: asking again while it waits returns it.
    async request(
        ctx: RequestContext,
        planId: number,
        reason: string,
    ): Promise<SalesPlanCancellationDto> {
        const text = reason.trim();
        if (!text || text.length > MAX_CANCELLATION_REASON) {
            throw new UserInputError(`Give a reason of 1 to ${MAX_CANCELLATION_REASON} characters`);
        }
        const { scope } = await this.visiblePlan(ctx, planId);
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: planId });
            if (!writesWholePlan(accessOf(scope, plan))) throw new ForbiddenError();
            if (isCompanyPlan(await planModelKindCode(this.connection, txCtx, planId)))
                throw new UserInputError('A company plan is revised, not cancelled');
            if (!scope.callerErpId || !scope.administratorId) {
                throw new UserInputError('Your account has no ERP user id to submit with');
            }
            const versionId = plan.effectiveVersionId;
            if (versionId === null) {
                throw new UserInputError('Only an approved, active plan can be cancelled');
            }
            if (!stillRunning(plan)) throw new UserInputError('The plan period is over');
            const repo = this.connection.getRepository(txCtx, SalesPlanCancellation);
            const open = await repo.findOneBy({ versionId, status: 'pending' });
            if (open) return toDto(open, true);
            if (await hasOpenVersion(this.connection, txCtx, planId)) throw cancelOpenRevision();
            const saved = await repo.save(
                new SalesPlanCancellation({
                    number: await this.numbering.next(txCtx, 'sales-plan-cancellation'),
                    planId,
                    versionId,
                    revision: (await repo.countBy({ versionId })) + 1,
                    reason: text,
                    status: 'pending',
                    initiatorAdministratorId: scope.administratorId,
                    decidedAt: null,
                    decidedBy: null,
                    comment: null,
                    auto: false,
                }),
            );
            await this.port.enqueue(txCtx, saved.id as number);
            return toDto(saved, true);
        });
    }

    private async visiblePlan(
        ctx: RequestContext,
        planId: number,
    ): Promise<{ scope: PlanScope; plan: SalesPlan }> {
        const scope = await this.scopes.resolve(ctx);
        const plan = await this.connection.getRepository(ctx, SalesPlan).findOneBy({ id: planId });
        if (!plan || !(await this.read.isVisible(ctx, scope, planId))) {
            throw new EntityNotFoundError('SalesPlan', String(planId));
        }
        return { scope, plan };
    }
}

const stillRunning = (plan: SalesPlan): boolean => String(plan.periodEnd) >= todayIso();

// The reason and the comment are for readers of the whole plan, like the justification.
function toDto(row: SalesPlanCancellation, whole: boolean): SalesPlanCancellationDto {
    return {
        id: String(row.id),
        number: row.number,
        versionId: String(row.versionId),
        status: row.status,
        reason: whole ? row.reason : null,
        comment: whole ? row.comment : null,
        auto: row.auto,
        createdAt: row.createdAt,
        decidedAt: row.decidedAt,
    };
}
