import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { findBounded, withAggregateLock } from 'shared';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { allocateLines, validateLineTree, type LineAllocation, type LineDraft } from './line-tree';
import { insertLevels } from './line-writer';
import { SalesPlanKpiFreezeService } from './sales-plan-kpi-freeze.service';
import { SalesPlanTerritoryService } from './sales-plan-territory.service';
import {
    OPEN_VERSION_STATUSES,
    PLAN_LINE_CEILING,
    type FrozenKpi,
    type PlanBasis,
    type PlanSnapshot,
} from './types';

export interface CreatePlanInput {
    periodStart: string;
    periodEnd: string;
    departmentErpId: string;
    ownerAdministratorId: string;
    parentPlanId?: number | null;
    basis: PlanBasis;
    // A plan of one territory: the department, manager line and customer lines come from its composition on the period start.
    territoryId?: number | null;
    // The KPIs the plan is measured by; their definitions and slice members are frozen into the first version.
    kpiCodes: string[];
    createdByAdministratorId: string;
}

export const planLockKey = (planId: number): string => `sales-plan:${planId}`;

@Injectable()
export class SalesPlanService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly numbering: NumberingService,
        private readonly kpis: SalesPlanKpiFreezeService,
        private readonly territories: SalesPlanTerritoryService,
    ) {}

    async createPlan(
        ctx: RequestContext,
        input: CreatePlanInput,
    ): Promise<{ plan: SalesPlan; version: SalesPlanVersion }> {
        if (input.periodStart > input.periodEnd)
            throw new Error('The period ends before it starts');
        return this.connection.withTransaction(ctx, async txCtx => {
            const frozen = await this.kpis.freeze(
                txCtx,
                input.kpiCodes,
                input.periodStart,
                input.periodEnd,
            );
            const territoryId = input.territoryId ?? null;
            const composed =
                territoryId === null
                    ? null
                    : await this.territories.compose(
                          txCtx,
                          territoryId,
                          input.periodStart,
                          Object.keys(frozen.kpis),
                          frozen.sets,
                      );
            const number = await this.numbering.next(txCtx, 'sales-plan');
            const plan = await this.connection.getRepository(txCtx, SalesPlan).save(
                new SalesPlan({
                    number,
                    periodStart: input.periodStart,
                    periodEnd: input.periodEnd,
                    departmentErpId: composed?.composition.departmentErpId ?? input.departmentErpId,
                    territoryId,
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
                snapshot: {
                    method: 'manual',
                    filters: {},
                    baseline: null,
                    ...frozen,
                    ...composed?.snapshot,
                },
            });
            if (composed) {
                await insertLevels(
                    this.connection.getRepository(txCtx, SalesPlanLine),
                    version.id as number,
                    this.territories.linesFor(Object.keys(frozen.kpis), composed),
                );
            }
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
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: planId });
            validateLineTree(lines, { territory: plan.territoryId !== null });
            assertKnownKpis(version.snapshot, lines);
            const repo = this.connection.getRepository(txCtx, SalesPlanLine);
            await repo.delete({ versionId });
            await insertLevels(repo, versionId, lines);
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
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        const additive = additiveKpis(version.snapshot);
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

    // A new draft from the latest version, whatever closed it; only a revision of an approved plan needs a justification.
    async revise(
        ctx: RequestContext,
        planId: number,
        justification: string | null,
        createdByAdministratorId: string,
    ): Promise<SalesPlanVersion> {
        return withAggregateLock(this.connection, ctx, planLockKey(planId), async txCtx => {
            const versions = this.connection.getRepository(txCtx, SalesPlanVersion);
            const [source] = await findBounded(versions, {
                where: { planId },
                order: { versionNumber: 'DESC' },
            });
            if (!source) throw new Error('The plan has no version to revise');
            if (OPEN_VERSION_STATUSES.includes(source.status)) {
                throw new Error('The plan already has an open version');
            }
            if (source.status === 'approved' && !justification?.trim()) {
                throw new Error('Revising an approved plan needs a justification');
            }
            const plan = await this.connection
                .getRepository(txCtx, SalesPlan)
                .findOneByOrFail({ id: planId });
            const drafts = await this.loadDrafts(txCtx, source.id as number);
            const revised =
                plan.territoryId !== null && source.snapshot
                    ? await this.territories.revise(
                          txCtx,
                          plan.territoryId,
                          source.snapshot,
                          drafts,
                      )
                    : { snapshot: source.snapshot, lines: drafts };
            const next = await this.insertVersion(txCtx, {
                planId,
                versionNumber: source.versionNumber + 1,
                basis: source.basis,
                justification: justification?.trim() ? justification : source.justification,
                previousVersionId: source.id as number,
                createdByAdministratorId,
                snapshot: revised.snapshot,
            });
            await insertLevels(
                this.connection.getRepository(txCtx, SalesPlanLine),
                next.id as number,
                revised.lines,
            );
            return next;
        });
    }

    private async loadDrafts(ctx: RequestContext, versionId: number): Promise<LineDraft[]> {
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId }, order: { id: 'ASC' } },
            PLAN_LINE_CEILING,
        );
        return lines.map(line => ({
            key: String(line.id),
            parentKey: line.parentLineId === null ? null : String(line.parentLineId),
            kind: line.kind,
            subjectId: line.subjectId,
            metric: line.metric,
            targetAmount: line.targetAmount,
            proposalAmount: line.proposalAmount,
            amount: line.amount,
        }));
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
            snapshot: PlanSnapshot | null;
        },
    ): Promise<SalesPlanVersion> {
        const { snapshot, ...columns } = input;
        const version = new SalesPlanVersion({
            ...columns,
            status: 'draft',
            submittedAt: null,
            decidedBy: null,
            decidedAt: null,
        });
        version.snapshot = snapshot;
        return this.connection.getRepository(ctx, SalesPlanVersion).save(version);
    }

    private async planIdOf(ctx: RequestContext, versionId: number): Promise<number> {
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneByOrFail({ id: versionId });
        return version.planId;
    }
}

export const additiveKpis = (snapshot: PlanSnapshot | null): Set<string> =>
    new Set(
        Object.entries(snapshot?.kpis ?? {})
            .filter(([, kpi]) => kpi.additive)
            .map(([code]) => code),
    );

// A line belongs to a KPI the plan froze; anything else is a typo or a KPI the plan did not pick.
export function assertKnownKpis(snapshot: PlanSnapshot | null, lines: readonly LineDraft[]): void {
    const known = snapshot?.kpis ?? {};
    const missing = [...new Set(lines.map(line => line.metric))].filter(code => !(code in known));
    if (missing.length) throw new Error(`Unknown plan metric ${missing.join(', ')}`);
}

export type { FrozenKpi };
