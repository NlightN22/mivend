import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded, withAggregateLock } from 'shared';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { syncPlanClosed } from './plan-closed-state';
import { assertTransition, statusOfOutcome } from './plan-version-machine';
import { planLockKey } from './sales-plan.service';
import { PLAN_LINE_CEILING, type DecisionOutcome, type PlanSnapshot } from './types';

const loggerCtx = 'SalesPlanning';

export type DecisionResult =
    | { applied: true }
    | { applied: false; reason: 'not-submitted' | 'stale-version' };

export type SubmitSnapshot = Pick<PlanSnapshot, 'method' | 'filters' | 'baseline'>;

@Injectable()
export class SalesPlanLifecycleService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Freezes the version and the measure definitions it was planned with; the caller sends it to the approvals service.
    async submit(
        ctx: RequestContext,
        versionId: number,
        snapshot: SubmitSnapshot,
    ): Promise<SalesPlanVersion> {
        const planId = await this.planIdOf(ctx, versionId);
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const version = await versions.findOneByOrFail({ id: versionId });
            assertTransition(version.status, 'submitted');
            const lines = await findBounded(
                this.connection.getRepository(txCtx, SalesPlanLine),
                { where: { versionId } },
                PLAN_LINE_CEILING,
            );
            if (lines.length === 0) throw new Error('An empty plan cannot be submitted');
            version.status = 'submitted';
            version.submittedAt = new Date();
            version.snapshot = {
                ...version.snapshot,
                ...snapshot,
                kpis: version.snapshot?.kpis ?? {},
                sets: version.snapshot?.sets ?? {},
            };
            return versions.save(version);
        });
    }

    // A user withdraws a draft; the plan can then be revised again from it.
    async cancelDraft(ctx: RequestContext, versionId: number): Promise<SalesPlanVersion> {
        const planId = await this.planIdOf(ctx, versionId);
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const version = await versions.findOneByOrFail({ id: versionId });
            if (version.status !== 'draft') throw new Error('Only a draft can be withdrawn');
            version.status = 'cancelled';
            const saved = await versions.save(version);
            await syncPlanClosed(this.connection, txCtx, planId);
            return saved;
        });
    }

    // A decision of the approvals service. A result for a version that is not waiting, or an older one, is ignored.
    async applyDecision(
        ctx: RequestContext,
        input: {
            versionId: number;
            entityVersion: number;
            outcome: DecisionOutcome;
            decidedBy: string;
        },
    ): Promise<DecisionResult> {
        const planId = await this.planIdOf(ctx, input.versionId);
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const version = await versions.findOneByOrFail({ id: input.versionId });
            if (version.status !== 'submitted')
                return this.ignored(input.versionId, 'not-submitted');
            if (version.versionNumber !== input.entityVersion) {
                return this.ignored(input.versionId, 'stale-version');
            }
            const target = statusOfOutcome(input.outcome);
            assertTransition(version.status, target);
            if (target === 'approved') await this.supersedeApproved(txCtx, planId);
            version.status = target;
            version.decidedBy = input.decidedBy;
            version.decidedAt = new Date();
            await versions.save(version);
            await syncPlanClosed(this.connection, txCtx, planId);
            if (target === 'approved') {
                await this.connection
                    .getRepository(txCtx, SalesPlan)
                    .update({ id: planId }, { effectiveVersionId: version.id as number });
            }
            return { applied: true } as const;
        });
    }

    private async supersedeApproved(ctx: RequestContext, planId: number): Promise<void> {
        const versions = this.connection.getRepository(ctx, SalesPlanVersion);
        const approved = await versions.findOneBy({ planId, status: 'approved' });
        if (!approved) return;
        assertTransition(approved.status, 'superseded');
        approved.status = 'superseded';
        await versions.save(approved);
    }

    private ignored(versionId: number, reason: 'not-submitted' | 'stale-version'): DecisionResult {
        Logger.warn(`Decision for plan version ${versionId} ignored: ${reason}`, loggerCtx);
        return { applied: false, reason };
    }

    private async planIdOf(ctx: RequestContext, versionId: number): Promise<number> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        return version.planId;
    }
}
