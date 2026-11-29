import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { clampSkip, clampTake, findBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { allocateLines } from './line-tree';
import { lineVisibility } from './line-scope';
import { SalesPlanNamesService, subjectKey } from './sales-plan-names.service';
import { applyPlanFilter, applyPlanSort } from './sales-plan-list-query';
import { SalesPlanScopeService, type PlanScope } from './sales-plan-scope.service';
import { toPlanDto, toVersionDto } from './sales-plan-mapping';
import type {
    SalesPlanDto,
    SalesPlanLineDto,
    SalesPlanListOptions,
    SalesPlanListPage,
    SalesPlanVersionDto,
} from './sales-plan-api.types';
import { PLAN_LINE_CEILING, PLAN_VERSION_STATUSES, type PlanVersionStatus } from './types';

const VERSION_JOIN = `"v"."id" = (SELECT "lv"."id" FROM "sales_plan_version" "lv"
    WHERE "lv"."planId" = "p"."id" ORDER BY "lv"."versionNumber" DESC LIMIT 1)`;
const PLAN_VERSIONS_CEILING = 1_000;

// Reads inside the caller's salesPlan scope; an invisible plan answers like a missing one.
@Injectable()
export class SalesPlanReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly names: SalesPlanNamesService,
    ) {}

    async list(
        ctx: RequestContext,
        options: SalesPlanListOptions | null | undefined,
        canEditRight: boolean,
    ): Promise<SalesPlanListPage> {
        const scope = await this.scopes.resolve(ctx);
        const qb = this.baseQuery(ctx, scope, options);
        if (options?.status) qb.andWhere('"v"."status" = :chipStatus', { chipStatus: options.status });
        const totalItems = await qb.getCount();
        const take = clampTake(options?.take ?? undefined);
        if (take === 0) return { items: [], totalItems };
        applyPlanSort(qb, options?.sort ?? undefined);
        const rows = await qb
            .select('"p"."id"', 'planId')
            .addSelect('"v"."id"', 'versionId')
            .offset(clampSkip(options?.skip ?? undefined))
            .limit(take)
            .getRawMany<{ planId: number; versionId: number }>();
        const items = await this.hydrate(
            ctx,
            rows.map(row => row.planId),
            scope,
            canEditRight,
        );
        return { items, totalItems };
    }

    async statusCounts(
        ctx: RequestContext,
        options: SalesPlanListOptions | null | undefined,
    ): Promise<Array<{ status: PlanVersionStatus; count: number }>> {
        const scope = await this.scopes.resolve(ctx);
        const rows = await this.baseQuery(ctx, scope, options)
            .select('"v"."status"', 'status')
            .addSelect('COUNT(*)', 'count')
            .orderBy()
            .groupBy('"v"."status"')
            .getRawMany<{ status: PlanVersionStatus; count: string }>();
        const counts = new Map(rows.map(row => [row.status, Number(row.count)]));
        return PLAN_VERSION_STATUSES.map(status => ({ status, count: counts.get(status) ?? 0 }));
    }

    async plan(ctx: RequestContext, id: number, canEditRight: boolean): Promise<SalesPlanDto | null> {
        const scope = await this.scopes.resolve(ctx);
        const visible = await this.baseQuery(ctx, scope, undefined)
            .andWhere('"p"."id" = :planId', { planId: id })
            .select('"p"."id"', 'planId')
            .getRawOne<{ planId: number }>();
        if (!visible) return null;
        return (await this.hydrate(ctx, [id], scope, canEditRight))[0] ?? null;
    }

    async versions(ctx: RequestContext, planId: number): Promise<SalesPlanVersionDto[]> {
        const scope = await this.scopes.resolve(ctx);
        if (!(await this.isVisible(ctx, scope, planId))) return [];
        const plan = await this.connection.getRepository(ctx, SalesPlan).findOneByOrFail({ id: planId });
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanVersion),
            { where: { planId }, order: { versionNumber: 'DESC' } },
            PLAN_VERSIONS_CEILING,
        );
        return rows.map(row => toVersionDto(plan, row));
    }

    async metrics(ctx: RequestContext): Promise<SalesPlanMetric[]> {
        return findBounded(this.connection.getRepository(ctx, SalesPlanMetric));
    }

    async lines(
        ctx: RequestContext,
        versionId: number,
        metric: string,
        parentLineId: number | null,
        window: { skip?: number | null; take?: number | null },
        canEditRight: boolean,
    ): Promise<SalesPlanLineDto[]> {
        const scope = await this.scopes.resolve(ctx);
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!version || !(await this.isVisible(ctx, scope, version.planId))) return [];
        const all = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId, metric }, order: { id: 'ASC' } },
            PLAN_LINE_CEILING,
        );
        const visibility = lineVisibility(
            all.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
            })),
            scope,
        );
        const shown = all.filter(
            line => visibility.inScope.has(line.id as number) || visibility.ancestors.has(line.id as number),
        );
        const allocation = await this.allocation(ctx, shown.filter(l => visibility.inScope.has(l.id as number)));
        const draft = version.status === 'draft';
        const page = shown
            .filter(line => parentLineId === null || line.parentLineId === parentLineId)
            .slice(clampSkip(window.skip ?? undefined), clampSkip(window.skip ?? undefined) + takeOf(window.take));
        const names = await this.names.subjects(ctx, page);
        return page.map(line => {
            const sums = allocation.get(line.id as number);
            const inScope = visibility.inScope.has(line.id as number);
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
                editable: draft && canEditRight && inScope,
            };
        });
    }

    async isVisible(ctx: RequestContext, scope: PlanScope, planId: number): Promise<boolean> {
        const row = await this.baseQuery(ctx, scope, undefined)
            .andWhere('"p"."id" = :planId', { planId })
            .select('"p"."id"', 'planId')
            .getRawOne();
        return row !== undefined;
    }

    private async allocation(ctx: RequestContext, lines: readonly SalesPlanLine[]) {
        const metrics = await this.metrics(ctx);
        const additive = new Set(metrics.filter(m => m.additive).map(m => m.code));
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

    private baseQuery(
        ctx: RequestContext,
        scope: PlanScope,
        options: SalesPlanListOptions | null | undefined,
    ): SelectQueryBuilder<SalesPlan> {
        const qb = this.connection
            .getRepository(ctx, SalesPlan)
            .createQueryBuilder('p')
            .leftJoin(SalesPlanVersion, 'v', VERSION_JOIN)
            .leftJoin(Department, 'd', '"d"."erpId" = "p"."departmentErpId"');
        if (scope.kind === 'department') {
            if (scope.departmentErpIds?.length) {
                qb.andWhere('"p"."departmentErpId" IN (:...scopeDepartments)', {
                    scopeDepartments: scope.departmentErpIds,
                });
            } else qb.andWhere('1 = 0');
        } else if (scope.kind === 'own') {
            if (scope.managerErpIds.size > 0) {
                qb.andWhere(
                    `EXISTS (SELECT 1 FROM "sales_plan_version" "sv"
                        JOIN "sales_plan_line" "sl" ON "sl"."versionId" = "sv"."id"
                        WHERE "sv"."planId" = "p"."id" AND "sl"."kind" = 'manager'
                        AND "sl"."subjectId" IN (:...scopeManagers))`,
                    { scopeManagers: [...scope.managerErpIds] },
                );
            } else qb.andWhere('1 = 0');
        }
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere('("p"."number" ILIKE :planSearch OR "d"."name" ILIKE :planSearch)', {
                planSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
            });
        }
        applyPlanFilter(qb, options?.filter ?? undefined);
        return qb;
    }

    private async hydrate(
        ctx: RequestContext,
        planIds: number[],
        scope: PlanScope,
        canEditRight: boolean,
    ): Promise<SalesPlanDto[]> {
        if (planIds.length === 0) return [];
        const plans = await findBounded(
            this.connection.getRepository(ctx, SalesPlan),
            { where: planIds.map(id => ({ id })) },
            planIds.length,
        );
        const versions = await this.connection.getRepository(ctx, SalesPlanVersion).query(
            `SELECT DISTINCT ON ("planId") * FROM "sales_plan_version"
             WHERE "planId" = ANY($1) ORDER BY "planId", "versionNumber" DESC`,
            [planIds],
        );
        const latest = new Map<number, SalesPlanVersion>(
            versions.map((row: SalesPlanVersion) => [row.planId, row]),
        );
        const departments = await this.names.departments(ctx, plans.map(p => p.departmentErpId));
        const owners = await this.names.administratorsById(ctx, plans.map(p => p.ownerAdministratorId));
        const byId = new Map(plans.map(plan => [plan.id as number, plan]));
        return planIds.flatMap(id => {
            const plan = byId.get(id);
            const version = latest.get(id);
            if (!plan || !version) return [];
            return [toPlanDto(plan, version, departments, owners, scope.kind !== 'own' && canEditRight)];
        });
    }
}

const takeOf = (take: number | null | undefined): number => Math.min(Math.max(take ?? 5_000, 0), PLAN_LINE_CEILING);
