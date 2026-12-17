import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { clampSkip, clampTake, ctxQueryBounded, findBounded, getRawManyBounded } from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import { COMPANY_MODEL_KIND } from './company-plan-rules';
import { plansAwaitingCancellation } from './cancellation-rules';
import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanMetric } from './entities/sales-plan-metric.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { applyPlanFilter, applyPlanSort } from './sales-plan-list-query';
import { SalesPlanNamesService } from './sales-plan-names.service';
import { readsWholePlan, writesWholePlan } from './line-scope';
import { SalesPlanScopeService, accessOf, type PlanScope } from './sales-plan-scope.service';
import { toPlanDto, toVersionDto } from './sales-plan-mapping';
import { planModelSummaries } from './planning-model/plan-model-summaries';
import type {
    SalesPlanDto,
    SalesPlanListOptions,
    SalesPlanListPage,
    SalesPlanVersionDto,
} from './sales-plan-api.types';
import { PLAN_VERSION_STATUSES, type PlanVersionStatus } from './types';

const VERSION_JOIN = `"v"."id" = (SELECT "lv"."id" FROM "sales_plan_version" "lv"
    WHERE "lv"."planId" = "p"."id" ORDER BY "lv"."versionNumber" DESC LIMIT 1)`;
const PLAN_VERSIONS_CEILING = 1_000;
const STATUS_GROUP_CEILING = 50;
const PLAN_IDS_CEILING = 10_000;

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
        if (options?.status)
            qb.andWhere('"v"."status" = :chipStatus', { chipStatus: options.status });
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

    // Ids of every plan the caller may see (any revision); null for the company-wide scope.
    async visiblePlanIds(ctx: RequestContext): Promise<number[] | null> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind === 'all') return null;
        const rows = await getRawManyBounded<{ planId: number }>(
            this.baseQuery(ctx, scope, undefined, 'any').select('"p"."id"', 'planId').orderBy(),
            PLAN_IDS_CEILING,
        );
        return rows.map(row => row.planId);
    }

    async statusCounts(
        ctx: RequestContext,
        options: SalesPlanListOptions | null | undefined,
    ): Promise<Array<{ status: PlanVersionStatus; count: number }>> {
        const scope = await this.scopes.resolve(ctx);
        const rows = await getRawManyBounded<{ status: PlanVersionStatus; count: string }>(
            this.baseQuery(ctx, scope, options)
                .select('"v"."status"', 'status')
                .addSelect('COUNT(*)', 'count')
                .orderBy()
                .groupBy('"v"."status"'),
            STATUS_GROUP_CEILING,
        );
        const counts = new Map(rows.map(row => [row.status, Number(row.count)]));
        return PLAN_VERSION_STATUSES.map(status => ({ status, count: counts.get(status) ?? 0 }));
    }

    async plan(
        ctx: RequestContext,
        id: number,
        canEditRight: boolean,
    ): Promise<SalesPlanDto | null> {
        const scope = await this.scopes.resolve(ctx);
        const visible = await this.baseQuery(ctx, scope, undefined)
            .andWhere('"p"."id" = :planId', { planId: id })
            .select('"p"."id"', 'planId')
            .getRawOne<{ planId: number }>();
        if (!visible) return null;
        return (await this.hydrate(ctx, [id], scope, canEditRight))[0] ?? null;
    }

    // Readers of the whole plan see every revision; anyone else only the revisions that carry a line of the own.
    async versions(ctx: RequestContext, planId: number): Promise<SalesPlanVersionDto[]> {
        const scope = await this.scopes.resolve(ctx);
        if (!(await this.isVisible(ctx, scope, planId))) return [];
        const plan = await this.connection
            .getRepository(ctx, SalesPlan)
            .findOneByOrFail({ id: planId });
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanVersion),
            { where: { planId }, order: { versionNumber: 'DESC' } },
            PLAN_VERSIONS_CEILING,
        );
        const whole = readsWholePlan(accessOf(scope, plan));
        const own = whole
            ? null
            : await this.versionsWithOwnLines(
                  ctx,
                  scope,
                  rows.map(r => r.id as number),
              );
        return rows
            .filter(row => own === null || own.has(row.id as number))
            .map(row => toVersionDto(plan, row, whole));
    }

    private async versionsWithOwnLines(
        ctx: RequestContext,
        scope: PlanScope,
        versionIds: number[],
    ): Promise<Set<number>> {
        const parts: string[] = [];
        const params: unknown[] = [versionIds];
        if (scope.readErpIds.size > 0) {
            params.push([...scope.readErpIds]);
            parts.push(`("kind" IN ('head', 'manager') AND "subjectId" = ANY($${params.length}))`);
        }
        if (scope.territoryIds?.size) {
            params.push([...scope.territoryIds]);
            parts.push(
                `("kind" = 'distribution' AND split_part("subjectId", ':', 1) = ANY($${params.length}))`,
            );
        }
        if (parts.length === 0) return new Set();
        const rows = await ctxQueryBounded<{ versionId: number }>(
            this.connection,
            ctx,
            `SELECT DISTINCT "versionId" FROM "sales_plan_line"
              WHERE "versionId" = ANY($1) AND (${parts.join(' OR ')})`,
            params,
            PLAN_VERSIONS_CEILING,
        );
        return new Set(rows.map(row => row.versionId));
    }

    async metrics(ctx: RequestContext): Promise<SalesPlanMetric[]> {
        return findBounded(this.connection.getRepository(ctx, SalesPlanMetric));
    }

    // The plan is readable when the caller has a line of the own in any revision of it.
    async isVisible(ctx: RequestContext, scope: PlanScope, planId: number): Promise<boolean> {
        const row = await this.baseQuery(ctx, scope, undefined, 'any')
            .andWhere('"p"."id" = :planId', { planId })
            .select('"p"."id"', 'planId')
            .getRawOne();
        return row !== undefined;
    }

    private baseQuery(
        ctx: RequestContext,
        scope: PlanScope,
        options: SalesPlanListOptions | null | undefined,
        mode: 'latest' | 'any' = 'latest',
    ): SelectQueryBuilder<SalesPlan> {
        const qb = this.connection
            .getRepository(ctx, SalesPlan)
            .createQueryBuilder('p')
            .leftJoin(SalesPlanVersion, 'v', VERSION_JOIN)
            .leftJoin(Department, 'd', '"d"."erpId" = "p"."departmentErpId"');
        this.applyVisibility(qb, scope, mode);
        const term = options?.search?.trim();
        if (term) {
            qb.andWhere('("p"."number" ILIKE :planSearch OR "d"."name" ILIKE :planSearch)', {
                planSearch: `%${term.replace(/[\\%_]/g, '\\$&')}%`,
            });
        }
        applyPlanFilter(qb, options?.filter ?? undefined, scope);
        return qb;
    }

    // A plan is listed when the caller or someone below them owns it, or carries a line of theirs.
    private applyVisibility(
        qb: SelectQueryBuilder<SalesPlan>,
        scope: PlanScope,
        mode: 'latest' | 'any',
    ): void {
        if (scope.kind === 'all') return;
        const conditions: string[] = [];
        const params: Record<string, unknown> = {};
        if (scope.administratorId !== null) {
            conditions.push('"p"."ownerAdministratorId" = :scopeAdmin');
            params.scopeAdmin = scope.administratorId;
        }
        if (scope.kind === 'team' && scope.teamAdministratorIds.length > 0) {
            conditions.push('"p"."ownerAdministratorId" IN (:...scopeTeam)');
            params.scopeTeam = scope.teamAdministratorIds;
        }
        const lineIn = (where: string): string =>
            mode === 'latest'
                ? `EXISTS (SELECT 1 FROM "sales_plan_line" "sl"
                    WHERE "sl"."versionId" = "v"."id" AND ${where})`
                : `EXISTS (SELECT 1 FROM "sales_plan_version" "sv"
                    JOIN "sales_plan_line" "sl" ON "sl"."versionId" = "sv"."id"
                    WHERE "sv"."planId" = "p"."id" AND ${where})`;
        if (scope.readErpIds.size > 0) {
            conditions.push(
                lineIn(
                    `"sl"."kind" IN ('head', 'manager') AND "sl"."subjectId" IN (:...scopePeople)`,
                ),
            );
            params.scopePeople = [...scope.readErpIds];
        }
        if (scope.territoryIds?.size) {
            conditions.push(
                lineIn(
                    `"sl"."kind" = 'distribution' AND split_part("sl"."subjectId", ':', 1) IN (:...scopeTerritories)`,
                ),
            );
            params.scopeTerritories = [...scope.territoryIds];
        }
        qb.andWhere(conditions.length ? `(${conditions.join(' OR ')})` : '1 = 0', params);
        // A company plan (financial model) is company-wide data: the company-wide scope alone sees it.
        qb.andWhere(
            `NOT EXISTS (SELECT 1 FROM "planning_model" "cm" JOIN "planning_model_kind" "ck" ON "ck"."id" = "cm"."kindId"
            WHERE "cm"."id" = "p"."modelId" AND "ck"."code" = :companyKind)`,
            { companyKind: COMPANY_MODEL_KIND },
        );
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
        const versions = await ctxQueryBounded<SalesPlanVersion>(
            this.connection,
            ctx,
            `SELECT DISTINCT ON ("planId") * FROM "sales_plan_version"
             WHERE "planId" = ANY($1) ORDER BY "planId", "versionNumber" DESC`,
            [planIds],
            planIds.length,
        );
        const latest = new Map<number, SalesPlanVersion>(versions.map(row => [row.planId, row]));
        const departments = await this.names.departments(
            ctx,
            plans.flatMap(p => (p.departmentErpId === null ? [] : [p.departmentErpId])),
        );
        const owners = await this.names.administratorsById(
            ctx,
            plans.map(p => p.ownerAdministratorId),
        );
        const awaiting = await plansAwaitingCancellation(this.connection, ctx, plans);
        const models = await planModelSummaries(this.connection, ctx, plans);
        const byId = new Map(plans.map(plan => [plan.id as number, plan]));
        return planIds.flatMap(id => {
            const plan = byId.get(id);
            const version = latest.get(id);
            if (!plan || !version) return [];
            const access = accessOf(scope, plan);
            return [
                toPlanDto(
                    plan,
                    version,
                    departments,
                    owners,
                    {
                        whole: writesWholePlan(access) && canEditRight,
                        lines: canEditRight,
                        wholeRead: readsWholePlan(access),
                        cancellationPending: awaiting.has(id),
                    },
                    plan.modelId === null ? null : (models.get(plan.modelId) ?? null),
                ),
            ];
        });
    }
}
