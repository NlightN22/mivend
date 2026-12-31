import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { lastDayOf } from './cycle-window-rules';
import { PLAN_LINE_CEILING } from './types';

const PLANS_PER_MONTHS = 200;

// The monthly plans of a territory for the given months, by month; a plan of another length is not a monthly plan.
export async function monthlyPlans(
    connection: TransactionalConnection,
    ctx: RequestContext,
    territoryId: number,
    months: readonly string[],
): Promise<Map<string, SalesPlan>> {
    const found = await findBounded(
        connection.getRepository(ctx, SalesPlan),
        { where: { territoryId, periodStart: In([...months]) }, order: { id: 'ASC' } },
        PLANS_PER_MONTHS,
    );
    const byMonth = new Map<string, SalesPlan>();
    for (const plan of found) {
        if (plan.periodEnd === lastDayOf(plan.periodStart) && !byMonth.has(plan.periodStart)) {
            byMonth.set(plan.periodStart, plan);
        }
    }
    return byMonth;
}

// The approved revision when there is one, else the open draft; null when the plan has neither.
export async function shownVersion(
    connection: TransactionalConnection,
    ctx: RequestContext,
    plan: SalesPlan,
): Promise<SalesPlanVersion | null> {
    const repo = connection.getRepository(ctx, SalesPlanVersion);
    if (plan.effectiveVersionId !== null) return repo.findOneBy({ id: plan.effectiveVersionId });
    return repo.findOne({ where: { planId: plan.id as number, status: 'draft' } });
}

export const openDraft = (
    connection: TransactionalConnection,
    ctx: RequestContext,
    planId: number,
): Promise<SalesPlanVersion | null> =>
    connection.getRepository(ctx, SalesPlanVersion).findOne({ where: { planId, status: 'draft' } });

export const versionLines = (
    connection: TransactionalConnection,
    ctx: RequestContext,
    versionId: number,
): Promise<SalesPlanLine[]> =>
    findBounded(
        connection.getRepository(ctx, SalesPlanLine),
        { where: { versionId } },
        PLAN_LINE_CEILING,
    );
