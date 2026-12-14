import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { planUnreconciled } from './allocation-errors';
import { reconciliationBreaks } from './allocation-rules';
import { PlanningModel } from './entities/planning-model.entity';
import type { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanAllocation } from './entities/sales-plan-allocation.entity';
import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { subtreeOf } from './line-writer-helpers';
import { additiveKpis } from './plan-kpi-lines';
import { PLAN_LINE_CEILING } from './types';

const ALLOCATION_CEILING = PLAN_LINE_CEILING;

// The stored reserves of a version and the rule that an approval needs every decomposition reconciled.
@Injectable()
export class AllocationReserveService {
    constructor(private readonly connection: TransactionalConnection) {}

    async reserves(ctx: RequestContext, versionId: number): Promise<Map<number, number>> {
        const rows = await findBounded(
            this.connection.getRepository(ctx, SalesPlanAllocation),
            { where: { versionId } },
            ALLOCATION_CEILING,
        );
        return new Map(rows.map(row => [row.parentLineId, row.reserveAmount]));
    }

    async reserveAllowed(ctx: RequestContext, plan: SalesPlan): Promise<boolean> {
        if (plan.modelId === null) return false;
        const model = await this.connection
            .getRepository(ctx, PlanningModel)
            .findOneBy({ id: plan.modelId });
        return model?.reserveAllowed ?? false;
    }

    // Throws PLAN_UNRECONCILED for the part of one anchor line: itself and everything below it.
    async assertReconciled(
        ctx: RequestContext,
        version: SalesPlanVersion,
        plan: SalesPlan,
        lines: readonly SalesPlanLine[],
        anchorLineId: number,
    ): Promise<void> {
        const scope = subtreeOf(lines, [anchorLineId], true);
        const breaks = reconciliationBreaks(
            lines.map(line => ({
                id: line.id as number,
                parentLineId: line.parentLineId,
                amount: line.amount,
                metric: line.metric,
            })),
            scope,
            await this.reserves(ctx, version.id as number),
            additiveKpis(version.snapshot),
            await this.reserveAllowed(ctx, plan),
        );
        if (breaks.length > 0) throw planUnreconciled(breaks);
    }
}
