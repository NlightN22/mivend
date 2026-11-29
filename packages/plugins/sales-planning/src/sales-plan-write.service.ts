import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    EventBus,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lineVisibility } from './line-scope';
import { validateLineTree, type LineDraft } from './line-tree';
import type { SalesPlanVersionDto } from './sales-plan-api.types';
import { toVersionDto } from './sales-plan-mapping';
import { SalesPlanSubmittedEvent } from './sales-plan-submitted.event';
import { SalesPlanLifecycleService } from './sales-plan-lifecycle.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService, type PlanScope } from './sales-plan-scope.service';
import { SalesPlanService, planLockKey, type CreatePlanInput } from './sales-plan.service';
import { PLAN_LINE_CEILING, type PlanBasis } from './types';

export interface CreateSalesPlanArgs {
    periodStart: Date;
    periodEnd: Date;
    departmentErpId: string;
    ownerAdministratorId?: string | null;
    parentPlanId?: string | null;
    basis: PlanBasis;
}

export interface LineInputArgs {
    key: string;
    parentKey?: string | null;
    kind: LineDraft['kind'];
    subjectId: string;
    metric: string;
    targetAmount: number;
    proposalAmount?: number | null;
    amount: number;
}

export interface LineChangeArgs {
    lineId: string;
    targetAmount?: number | null;
    amount?: number | null;
}

const isDay = (value: Date): string => value.toISOString().slice(0, 10);
const isMinorUnits = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

// Every write checks the salesPlan scope; the rights themselves are checked on the resolver.
@Injectable()
export class SalesPlanWriteService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly plans: SalesPlanService,
        private readonly lifecycle: SalesPlanLifecycleService,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
        private readonly eventBus: EventBus,
    ) {}

    async create(ctx: RequestContext, args: CreateSalesPlanArgs): Promise<number> {
        const scope = await this.scopes.resolve(ctx);
        this.assertWholePlanScope(scope);
        if (scope.departmentErpIds && !scope.departmentErpIds.includes(args.departmentErpId)) {
            throw new ForbiddenError();
        }
        const parentPlanId = args.parentPlanId ? Number(args.parentPlanId) : null;
        if (parentPlanId !== null && !(await this.read.isVisible(ctx, scope, parentPlanId))) {
            throw new EntityNotFoundError('SalesPlan', args.parentPlanId as string);
        }
        const actor = this.actorOf(scope);
        const input: CreatePlanInput = {
            periodStart: isDay(args.periodStart),
            periodEnd: isDay(args.periodEnd),
            departmentErpId: args.departmentErpId,
            ownerAdministratorId: args.ownerAdministratorId ?? actor,
            parentPlanId,
            basis: args.basis,
            createdByAdministratorId: actor,
        };
        const { plan } = await this.plans.createPlan(ctx, input);
        return plan.id as number;
    }

    async saveLines(
        ctx: RequestContext,
        versionId: number,
        lines: readonly LineInputArgs[],
    ): Promise<SalesPlanVersionDto> {
        const version = await this.wholePlanVersion(ctx, versionId);
        await this.plans.saveLines(
            ctx,
            versionId,
            lines.map(line => ({
                key: line.key,
                parentKey: line.parentKey ?? null,
                kind: line.kind,
                subjectId: line.subjectId,
                metric: line.metric,
                targetAmount: line.targetAmount,
                proposalAmount: line.proposalAmount ?? null,
                amount: line.amount,
            })),
        );
        return this.versionDto(ctx, version.id as number);
    }

    // Single-cell edits under the plan lock; the whole tree is validated again before the rows are written.
    async updateLines(
        ctx: RequestContext,
        versionId: number,
        changes: readonly LineChangeArgs[],
    ): Promise<SalesPlanVersionDto> {
        const version = await this.wholePlanVersion(ctx, versionId);
        await withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx => {
            const locked = await this.connection
                .getRepository(txCtx, SalesPlanVersion)
                .findOneByOrFail({ id: versionId });
            if (locked.status !== 'draft')
                throw new UserInputError('Only a draft version can be edited');
            const repo = this.connection.getRepository(txCtx, SalesPlanLine);
            const lines = await findBounded(repo, { where: { versionId } }, PLAN_LINE_CEILING);
            const byId = new Map(lines.map(line => [String(line.id), line]));
            for (const change of changes) {
                const line = byId.get(change.lineId);
                if (!line) throw new EntityNotFoundError('SalesPlanLine', change.lineId);
                if (change.targetAmount != null) line.targetAmount = change.targetAmount;
                if (change.amount != null) line.amount = change.amount;
            }
            validateLineTree(
                lines.map(line => ({
                    key: String(line.id),
                    parentKey: line.parentLineId === null ? null : String(line.parentLineId),
                    kind: line.kind,
                    subjectId: line.subjectId,
                    metric: line.metric,
                    targetAmount: line.targetAmount,
                    proposalAmount: line.proposalAmount,
                    amount: line.amount,
                })),
            );
            await repo.save(
                changes.map(c => byId.get(c.lineId) as SalesPlanLine),
                { chunk: 1000 },
            );
        });
        return this.versionDto(ctx, versionId);
    }

    // Bottom-up: only the proposal of a line the caller owns changes; the target stays with the head.
    async propose(
        ctx: RequestContext,
        versionId: number,
        proposals: ReadonlyArray<{ lineId: string; proposalAmount: number }>,
    ): Promise<SalesPlanVersionDto> {
        const scope = await this.scopes.resolve(ctx);
        const version = await this.visibleVersion(ctx, scope, versionId);
        for (const proposal of proposals) {
            if (!isMinorUnits(proposal.proposalAmount))
                throw new UserInputError('Invalid proposal');
        }
        await withAggregateLock(this.connection, ctx, planLockKey(version.planId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, SalesPlanVersion);
            const locked = await repo.findOneByOrFail({ id: versionId });
            if (locked.status !== 'draft')
                throw new UserInputError('Only a draft can take proposals');
            const lineRepo = this.connection.getRepository(txCtx, SalesPlanLine);
            const lines = await findBounded(lineRepo, { where: { versionId } }, PLAN_LINE_CEILING);
            const { inScope } = lineVisibility(
                lines.map(line => ({
                    id: line.id as number,
                    parentLineId: line.parentLineId,
                    kind: line.kind,
                    subjectId: line.subjectId,
                })),
                scope,
            );
            const byId = new Map(lines.map(line => [String(line.id), line]));
            for (const proposal of proposals) {
                const line = byId.get(proposal.lineId);
                if (!line || !inScope.has(line.id as number)) throw new ForbiddenError();
                line.proposalAmount = proposal.proposalAmount;
            }
            await lineRepo.save(
                proposals.map(p => byId.get(p.lineId) as SalesPlanLine),
                { chunk: 1000 },
            );
        });
        return this.versionDto(ctx, versionId);
    }

    async revise(
        ctx: RequestContext,
        planId: number,
        justification: string | null,
    ): Promise<SalesPlanVersionDto> {
        const scope = await this.scopes.resolve(ctx);
        this.assertWholePlanScope(scope);
        await this.assertVisiblePlan(ctx, scope, planId);
        const version = await this.plans.revise(ctx, planId, justification, this.actorOf(scope));
        return this.versionDto(ctx, version.id as number);
    }

    async cancelDraft(ctx: RequestContext, versionId: number): Promise<SalesPlanVersionDto> {
        await this.wholePlanVersion(ctx, versionId);
        await this.lifecycle.cancelDraft(ctx, versionId);
        return this.versionDto(ctx, versionId);
    }

    async submit(ctx: RequestContext, versionId: number): Promise<SalesPlanVersionDto> {
        await this.wholePlanVersion(ctx, versionId);
        await this.lifecycle.submit(ctx, versionId, {
            method: 'manual',
            filters: {},
            baseline: null,
        });
        await this.eventBus.publish(new SalesPlanSubmittedEvent(ctx, versionId));
        return this.versionDto(ctx, versionId);
    }

    async wholePlanVersion(ctx: RequestContext, versionId: number): Promise<SalesPlanVersion> {
        const scope = await this.scopes.resolve(ctx);
        this.assertWholePlanScope(scope);
        return this.visibleVersion(ctx, scope, versionId);
    }

    private async visibleVersion(
        ctx: RequestContext,
        scope: PlanScope,
        versionId: number,
    ): Promise<SalesPlanVersion> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!version || !(await this.read.isVisible(ctx, scope, version.planId))) {
            throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        }
        return version;
    }

    private async assertVisiblePlan(
        ctx: RequestContext,
        scope: PlanScope,
        planId: number,
    ): Promise<void> {
        if (!(await this.read.isVisible(ctx, scope, planId))) {
            throw new EntityNotFoundError('SalesPlan', String(planId));
        }
    }

    // Targets and submission are decided for the whole plan, so a manager (own scope) cannot do them.
    private assertWholePlanScope(scope: PlanScope): void {
        if (scope.kind === 'own') throw new ForbiddenError();
    }

    private actorOf(scope: PlanScope): string {
        if (!scope.administratorId) throw new ForbiddenError();
        return scope.administratorId;
    }

    async versionDto(ctx: RequestContext, versionId: number): Promise<SalesPlanVersionDto> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        return toVersionDto(plan, version);
    }
}
