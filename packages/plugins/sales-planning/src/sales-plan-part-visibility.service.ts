import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lineAccess, readsWholePlan } from './line-scope';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';

const PLANS_CEILING = 10_000;
const LINES_CEILING = 100_000;

export interface PartVisibility {
    // Every part of these plans is visible (null: of every plan).
    wholePlanIds: number[] | null;
    // Other parts are visible when their anchor line is one of these.
    anchorLineIds: number[];
}

// A part is visible like its anchor line is: the caller's own line and below, never peers or ancestors.
@Injectable()
export class SalesPlanPartVisibilityService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly reads: SalesPlanReadService,
    ) {}

    async visibleParts(ctx: RequestContext): Promise<PartVisibility> {
        const scope = await this.scopes.resolve(ctx);
        const planIds = await this.reads.visiblePlanIds(ctx);
        if (planIds === null) return { wholePlanIds: null, anchorLineIds: [] };
        if (planIds.length === 0) return { wholePlanIds: [], anchorLineIds: [] };
        const plans = await findBounded(
            this.connection.getRepository(ctx, SalesPlan),
            { where: { id: In(planIds) } },
            PLANS_CEILING,
        );
        const whole = plans.filter(plan => readsWholePlan(accessOf(scope, plan)));
        const partial = plans.filter(plan => !whole.includes(plan));
        if (partial.length === 0) {
            return { wholePlanIds: whole.map(plan => plan.id as number), anchorLineIds: [] };
        }
        const versions = await findBounded(
            this.connection.getRepository(ctx, SalesPlanVersion),
            { where: { planId: In(partial.map(plan => plan.id as number)) } },
            LINES_CEILING,
        );
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: In(versions.map(version => version.id as number)) } },
            LINES_CEILING,
        );
        const anchorLineIds: number[] = [];
        for (const version of versions) {
            const plan = partial.find(p => p.id === version.planId) as SalesPlan;
            const access = lineAccess(
                lines
                    .filter(line => line.versionId === version.id)
                    .map(line => ({
                        id: Number(line.id),
                        parentLineId: line.parentLineId,
                        kind: line.kind,
                        subjectId: line.subjectId,
                    })),
                accessOf(scope, plan),
            );
            anchorLineIds.push(...access.visible);
        }
        return { wholePlanIds: whole.map(plan => plan.id as number), anchorLineIds };
    }
}
