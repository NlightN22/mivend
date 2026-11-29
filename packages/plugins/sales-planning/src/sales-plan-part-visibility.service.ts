import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lineAccess, readsWholePlan, type ScopeLine } from './line-scope';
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
        const wholeIds = new Set(whole.map(plan => plan.id as number));
        const partial = new Map(
            plans.filter(plan => !wholeIds.has(plan.id as number)).map(plan => [plan.id, plan]),
        );
        if (partial.size === 0) return { wholePlanIds: [...wholeIds], anchorLineIds: [] };
        const versions = await findBounded(
            this.connection.getRepository(ctx, SalesPlanVersion),
            { where: { planId: In([...partial.keys()] as number[]) } },
            LINES_CEILING,
        );
        const lines = await findBounded(
            this.connection.getRepository(ctx, SalesPlanLine),
            { where: { versionId: In(versions.map(version => version.id as number)) } },
            LINES_CEILING,
        );
        const byVersion = new Map<number, ScopeLine[]>();
        for (const line of lines) {
            const list = byVersion.get(line.versionId) ?? [];
            list.push({
                id: Number(line.id),
                parentLineId: line.parentLineId,
                kind: line.kind,
                subjectId: line.subjectId,
            });
            byVersion.set(line.versionId, list);
        }
        const anchorLineIds: number[] = [];
        for (const version of versions) {
            const plan = partial.get(version.planId) as SalesPlan;
            const visible = lineAccess(
                byVersion.get(version.id as number) ?? [],
                accessOf(scope, plan),
            ).visible;
            for (const id of visible) anchorLineIds.push(id);
        }
        return { wholePlanIds: [...wholeIds], anchorLineIds };
    }
}
