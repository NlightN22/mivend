import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { findBounded, withAggregateLock } from 'shared';
import { In } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import {
    allocateLines,
    orderParentsFirst,
    validateLineTree,
    type LineAllocation,
    type LineDraft,
} from './line-tree';
import { OPEN_VERSION_STATUSES, PLAN_LINE_CEILING, type PlanBasis } from './types';

export interface CreatePlanInput {
    periodStart: string;
    periodEnd: string;
    departmentErpId: string;
    ownerAdministratorId: string;
    parentPlanId?: number | null;
    basis: PlanBasis;
    createdByAdministratorId: string;
}

export const planLockKey = (planId: number): string => `sales-plan:${planId}`;

@Injectable()
export class SalesPlanService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
    ) {}

    async createPlan(
        ctx: RequestContext,
        input: CreatePlanInput,
    ): Promise<{ plan: SalesPlan; version: SalesPlanVersion }> {
        if (input.periodStart > input.periodEnd)
            throw new Error('The period ends before it starts');
        return this.connection.withTransaction(ctx, async txCtx => {
            const number = await this.numbering.next(txCtx, 'sales-plan');
            const plan = await this.connection.getRepository(txCtx, SalesPlan).save(
                new SalesPlan({
                    number,
                    periodStart: input.periodStart,
                    periodEnd: input.periodEnd,
                    departmentErpId: input.departmentErpId,
                    ownerAdministratorId: input.ownerAdministratorId,
                    parentPlanId: input.parentPlanId ?? null,
                    effectiveVersionId: null,
                }),
            );
            const version = await this.insertVersion(txCtx, {
                planId: plan.id as number,
                versionNumber: 1,
                basis: input.basis,
                justification: null,
                previousVersionId: null,
                createdByAdministratorId: input.createdByAdministratorId,
            });
            return { plan, version };
        });
    }

    // Replaces every line of a draft: the tree is validated first, then written parents first.
    async saveLines(
        ctx: RequestContext,
        versionId: number,
        lines: readonly LineDraft[],
    ): Promise<void> {
        const planId = await this.planIdOf(ctx, versionId);
        await withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const version = await this.connection
                .getRepository(txCtx, SalesPlanVersion)
                .findOneByOrFail({ id: versionId });
            if (version.status !== 'draft') throw new Error('Only a draft version can be edited');
            validateLineTree(lines);
            await this.assertKnownMetrics(txCtx, lines);
            const repo = this.connection.getRepository(txCtx, SalesPlanLine);
            await repo.delete({ versionId });
            const idByKey = new Map<string, number>();
            for (const line of orderParentsFirst(lines)) {
                const saved = await repo.save(
                    new SalesPlanLine({
                        versionId,
                        parentLineId: line.parentKey === null ? null : idByKey.get(line.parentKey)!,
                        kind: line.kind,
                        subjectId: line.subjectId,
                        metric: line.metric,
                        targetAmount: line.targetAmount,
                        proposalAmount: line.proposalAmount,
                        amount: line.amount,
                    }),
                );
                idByKey.set(line.key, saved.id as number);
            }
        });
    }

    // Allocated sum and unallocated remainder per line; only additive measures are summed.
    async getAllocation(
        ctx: RequestContext,
        versionId: number,
    ): Promise<Map<number, LineAllocation>> {
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId } },
            PLAN_LINE_CEILING,
        );
        const additive = await this.additiveMetrics(ctx);
        const result = new Map<number, LineAllocation>();
        const summable = lines.filter(line => additive.has(line.metric));
        const allocation = allocateLines(
            summable.map(line => ({
                key: String(line.id),
                parentKey: line.parentLineId === null ? null : String(line.parentLineId),
                amount: line.amount,
            })),
        );
        for (const [key, value] of allocation) result.set(Number(key), value);
        return result;
    }

    // A new draft from the effective approved version, or from the returned one when nothing was approved.
    async revise(
        ctx: RequestContext,
        planId: number,
        justification: string | null,
        createdByAdministratorId: string,
    ): Promise<SalesPlanVersion> {
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const all = await findBounded(versions, {
                where: { planId },
                order: { versionNumber: 'DESC' },
            });
            if (all.some(v => OPEN_VERSION_STATUSES.includes(v.status))) {
                throw new Error('The plan already has an open version');
            }
            const approved = all.find(v => v.status === 'approved');
            const source = approved ?? all.find(v => v.status === 'returned');
            if (!source) throw new Error('The plan has no version to revise');
            if (approved && !justification?.trim()) {
                throw new Error('Revising an approved plan needs a justification');
            }
            const next = await this.insertVersion(txCtx, {
                planId,
                versionNumber: all[0].versionNumber + 1,
                basis: source.basis,
                justification,
                previousVersionId: source.id as number,
                createdByAdministratorId,
            });
            await this.copyLines(txCtx, source.id as number, next.id as number);
            return next;
        });
    }

    private async copyLines(ctx: RequestContext, from: number, to: number): Promise<void> {
        const repo = this.connection.getRepository(ctx, SalesPlanLine);
        const lines = await findBounded(
            repo,
            { where: { versionId: from }, order: { id: 'ASC' } },
            PLAN_LINE_CEILING,
        );
        const idMap = new Map<number, number>();
        for (const line of lines) {
            const copy = await repo.save(
                new SalesPlanLine({
                    versionId: to,
                    parentLineId: line.parentLineId === null ? null : idMap.get(line.parentLineId)!,
                    kind: line.kind,
                    subjectId: line.subjectId,
                    metric: line.metric,
                    targetAmount: line.targetAmount,
                    proposalAmount: line.proposalAmount,
                    amount: line.amount,
                }),
            );
            idMap.set(line.id as number, copy.id as number);
        }
    }

    private insertVersion(
        ctx: RequestContext,
        input: {
            planId: number;
            versionNumber: number;
            basis: PlanBasis;
            justification: string | null;
            previousVersionId: number | null;
            createdByAdministratorId: string;
        },
    ): Promise<SalesPlanVersion> {
        return this.connection.getRepository(ctx, SalesPlanVersion).save(
            new SalesPlanVersion({
                ...input,
                status: 'draft',
                snapshot: null,
                submittedAt: null,
                decidedBy: null,
                decidedAt: null,
            }),
        );
    }

    private async planIdOf(ctx: RequestContext, versionId: number): Promise<number> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        return version.planId;
    }

    private async additiveMetrics(ctx: RequestContext): Promise<Set<string>> {
        const metrics = await findBounded(this.connection.getRepository(ctx, SalesPlanMetric));
        return new Set(metrics.filter(m => m.additive).map(m => m.code));
    }

    private async assertKnownMetrics(
        ctx: RequestContext,
        lines: readonly LineDraft[],
    ): Promise<void> {
        const wanted = [...new Set(lines.map(line => line.metric))];
        const known = await findBounded(this.connection.getRepository(ctx, SalesPlanMetric), {
            where: { code: In(wanted) },
        });
        const missing = wanted.filter(code => !known.some(m => m.code === code));
        if (missing.length) throw new Error(`Unknown plan metric ${missing.join(', ')}`);
    }
}
