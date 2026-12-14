import { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';
import { In } from 'typeorm';

import { PlanningModel } from '../entities/planning-model.entity';
import type { SalesPlan } from '../entities/sales-plan.entity';
import type { PlanModelSummary } from '../sales-plan-mapping';

export async function planModelSummaries(
    connection: TransactionalConnection,
    ctx: RequestContext,
    plans: readonly SalesPlan[],
): Promise<Map<number, PlanModelSummary>> {
    const ids = [...new Set(plans.flatMap(p => (p.modelId === null ? [] : [p.modelId])))];
    if (ids.length === 0) return new Map();
    const rows = await findBounded(
        connection.getRepository(ctx, PlanningModel),
        { where: { id: In(ids) }, relations: { kind: true } },
        ids.length,
    );
    return new Map(
        rows.map(m => [
            m.id as number,
            {
                name: m.name,
                kindCode: m.kind!.code,
                granularity: m.granularity,
                compositionPolicy: m.compositionPolicy,
            },
        ]),
    );
}
