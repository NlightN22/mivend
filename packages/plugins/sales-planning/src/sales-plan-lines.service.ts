import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampSkip, findBounded } from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { totalBaseOf } from './count-kpi';
import { deliveryPointBase } from './count-fact-points';
import { allocateLines, type LineAllocation } from './line-tree';
import { levelOf, lineAccess, type LineAccess } from './line-scope';
import type { SalesPlanLineDto } from './sales-plan-api.types';
import { diffLines, type DiffLine, type DiffRow } from './sales-plan-diff';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';
import { additiveKpis } from './plan-kpi-lines';
import { PLAN_LINE_CEILING, type PlanSnapshot } from './types';

export interface VisibleLines {
    version: SalesPlanVersion;
    plan: SalesPlan;
    shown: SalesPlanLine[];
    access: LineAccess;
    allocation: Map<number, LineAllocation>;
}

const takeOf = (take: number | null | undefined): number =>
    Math.min(Math.max(take ?? 5_000, 0), PLAN_LINE_CEILING);

// Lines of one version inside the caller's scope, with the allocation sums computed from those lines only.
@Injectable()
export class SalesPlanLinesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly names: SalesPlanNamesService,
        private readonly read: SalesPlanReadService,
    ) {}

    async lines(
        ctx: RequestContext,
        versionId: number,
        metric: string,
        parentLineId: number | null,
        window: { skip?: number | null; take?: number | null },
        canEditRight: boolean,
    ): Promise<SalesPlanLineDto[]> {
        const view = await this.visibleLines(ctx, versionId, metric);
        if (!view) return [];
        const { version, shown, access, allocation } = view;
        const draft = version.status === 'draft';
        const page = levelOf(shown, parentLineId).slice(
            clampSkip(window.skip ?? undefined),
            clampSkip(window.skip ?? undefined) + takeOf(window.take),
        );
        const names = await this.names.subjects(ctx, page);
        const points = version.snapshot?.kpis[metric]?.count?.countingUnit === 'delivery-point';
        const pointsBase = points
            ? await deliveryPointBase(this.connection, ctx, version.snapshot?.members ?? [])
            : null;
        return page.map(line => {
            const sums = allocation.get(line.id as number);
            const id = line.id as number;
            const totalBase = totalBaseOf(version.snapshot, line, pointsBase);
            return {
                id: String(line.id),
                parentLineId: line.parentLineId === null ? null : String(line.parentLineId),
                kind: line.kind,
                subjectId: line.subjectId,
                subjectName: names.get(subjectKey(line.kind, line.subjectId)) ?? null,
                metric: line.metric,
                targetAmount: line.targetAmount,
                proposalAmount: line.proposalAmount,
                amount: line.amount,
                allocated: sums?.allocated ?? 0,
                remainder: sums?.remainder ?? 0,
                editable: draft && canEditRight && access.writable.has(id),
                proposable: draft && canEditRight && access.proposable.has(id),
                // Customer lines are the only children the editor adds under a manager; a count KPI has none.
                canAddChildren:
                    draft &&
                    canEditRight &&
                    access.attachable.has(id) &&
                    !(line.kind === 'manager' && totalBase !== null),
                totalBase,
            };
        });
    }

    async versionDiff(
        ctx: RequestContext,
        fromVersionId: number,
        toVersionId: number,
    ): Promise<DiffRow[]> {
        const [from, to] = await Promise.all([
            this.visibleLines(ctx, fromVersionId),
            this.visibleLines(ctx, toVersionId),
        ]);
        if (!from || !to || from.version.planId !== to.version.planId) return [];
        const plain = (view: VisibleLines): DiffLine[] =>
            view.shown.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
                metric: line.metric,
                amount: line.amount,
            }));
        return diffLines(plain(from), plain(to));
    }

    // Only the caller's own lines and everything below them; null when the plan is not visible to the caller.
    async visibleLines(
        ctx: RequestContext,
        versionId: number,
        metric?: string,
    ): Promise<VisibleLines | null> {
        const scope = await this.scopes.resolve(ctx);
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!version || !(await this.read.isVisible(ctx, scope, version.planId))) return null;
        const all = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: metric ? { versionId, metric } : { versionId }, order: { id: 'ASC' } },
            PLAN_LINE_CEILING,
        );
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: version.planId });
        const access = lineAccess(
            all.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
            })),
            accessOf(scope, plan),
        );
        const shown = all.filter(line => access.visible.has(line.id as number));
        return {
            version,
            plan,
            shown,
            access,
            allocation: this.allocation(shown, version.snapshot),
        };
    }

    private allocation(
        lines: readonly SalesPlanLine[],
        snapshot: PlanSnapshot | null,
    ): Map<number, LineAllocation> {
        const additive = additiveKpis(snapshot);
        const inScope = new Set(lines.map(line => line.id as number));
        return new Map(
            [
                ...allocateLines(
                    lines
                        .filter(line => additive.has(line.metric))
                        .map(line => ({
                            key: String(line.id),
                            parentKey:
                                line.parentLineId !== null && inScope.has(line.parentLineId)
                                    ? String(line.parentLineId)
                                    : null,
                            amount: line.amount,
                        })),
                ),
            ].map(([key, value]) => [Number(key), value] as const),
        );
    }
}
