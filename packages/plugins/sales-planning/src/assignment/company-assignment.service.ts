import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    ForbiddenError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { COMPANY_MODEL_KIND } from '../company-plan-rules';
import { SalesPlanCompanyAssignment } from '../entities/sales-plan-company-assignment.entity';
import { SalesPlanVersion } from '../entities/sales-plan-version.entity';
import { monthBounds } from '../gap/month-bounds';
import { hierarchySummableKpis } from '../plan-kpi-lines';
import { SalesPlanScopeService } from '../sales-plan-scope.service';
import { planLockKey } from '../sales-plan.service';
import { assertAssignments, type AssignmentInput } from './company-assignment-rules';

const CEILING = 5_000;

export interface AssignmentRowDto {
    versionId: string;
    territoryId: string;
    territoryName: string;
    metric: string;
    amount: number;
}

interface VersionRow {
    id: number;
    planId: number;
    status: string;
}

// The company target given to the heads of territories: written in a draft of the company plan, read by the head of the territory.
@Injectable()
export class CompanyAssignmentService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
    ) {}

    async replace(
        ctx: RequestContext,
        versionId: number,
        items: readonly AssignmentInput[],
    ): Promise<AssignmentRowDto[]> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.kind !== 'all') throw new ForbiddenError();
        const found = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!found || !(await this.isCompanyPlan(ctx, found.planId))) {
            throw new EntityNotFoundError('SalesPlanVersion', String(versionId));
        }
        await withAggregateLock(this.connection, ctx, planLockKey(found.planId), async txCtx => {
            const version = await this.connection
                .getRepository(txCtx, SalesPlanVersion)
                .findOneByOrFail({ id: versionId });
            if (version.status !== 'draft') {
                throw new UserInputError('Only a draft version can be edited');
            }
            assertAssignments(items, hierarchySummableKpis(version.snapshot));
            await this.assertTerritories(txCtx, items);
            const repo = this.connection.getRepository(txCtx, SalesPlanCompanyAssignment);
            await repo.delete({ versionId });
            if (items.length > 0) {
                await repo.save(
                    items.map(i => new SalesPlanCompanyAssignment({ ...i, versionId })),
                    { chunk: 1000 },
                );
            }
        });
        return this.rows(ctx, versionId, null);
    }

    // The general director (company-wide scope) reads every row and any version; a head only the rows of own territories of the current approved one.
    async read(
        ctx: RequestContext,
        month: string,
        versionId: number | null,
    ): Promise<AssignmentRowDto[]> {
        const scope = await this.scopes.resolve(ctx);
        const all = scope.kind === 'all';
        if (versionId !== null) {
            if (!all) throw new ForbiddenError();
            return this.rows(ctx, versionId, null);
        }
        if (!all && scope.administratorId === null) return [];
        const { from, to } = monthBounds(month);
        const [current] = await ctxQueryBounded<VersionRow>(
            this.connection,
            ctx,
            `SELECT v."id", v."planId", v."status"
               FROM "sales_plan" p
               JOIN "planning_model" m ON m."id" = p."modelId"
               JOIN "planning_model_kind" k ON k."id" = m."kindId" AND k."code" = $3
               JOIN "sales_plan_version" v ON v."id" = p."effectiveVersionId" AND v."status" = 'approved'
              WHERE p."periodStart" = $1 AND p."periodEnd" = $2`,
            [from, to, COMPANY_MODEL_KIND],
            10,
        );
        return current ? this.rows(ctx, current.id, all ? null : scope.administratorId) : [];
    }

    private rows(
        ctx: RequestContext,
        versionId: number,
        headAdministratorId: string | null,
    ): Promise<AssignmentRowDto[]> {
        return ctxQueryBounded<AssignmentRowDto>(
            this.connection,
            ctx,
            `SELECT a."versionId"::text AS "versionId", a."territoryId"::text AS "territoryId",
                    t."name" AS "territoryName", a."metric", a."amount"::float8 AS "amount"
               FROM "sales_plan_company_assignment" a
               JOIN "territory" t ON t."id" = a."territoryId"
              WHERE a."versionId" = $1 AND ($2::text IS NULL OR t."headAdministratorId" = $2)
              ORDER BY t."name", a."metric"`,
            [versionId, headAdministratorId],
            CEILING,
        );
    }

    private async assertTerritories(
        ctx: RequestContext,
        items: readonly AssignmentInput[],
    ): Promise<void> {
        const ids = [...new Set(items.map(i => i.territoryId))];
        if (ids.length === 0) return;
        const found = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT "id" FROM "territory" WHERE "id" = ANY($1) AND "status" = 'active'`,
            [ids],
            CEILING,
        );
        if (found.length !== ids.length) throw new UserInputError('Unknown or inactive territory');
    }

    private async isCompanyPlan(ctx: RequestContext, planId: number): Promise<boolean> {
        const rows = await ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT p."id" FROM "sales_plan" p
               JOIN "planning_model" m ON m."id" = p."modelId"
               JOIN "planning_model_kind" k ON k."id" = m."kindId" AND k."code" = $2
              WHERE p."id" = $1`,
            [planId, COMPANY_MODEL_KIND],
            5,
        );
        return rows.length === 1;
    }
}
