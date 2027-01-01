import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { allocateLines, type LineAllocation } from './line-tree';
import { hierarchySummableKpis } from './plan-kpi-lines';
import { PLAN_LINE_CEILING } from './types';

// Allocated sum and unallocated remainder per line; only additive measures are summed.
export async function versionAllocation(
    connection: TransactionalConnection,
    ctx: RequestContext,
    versionId: number,
): Promise<Map<number, LineAllocation>> {
    const lines = await findBounded(
        connection.getRepository(ctx, SalesPlanLine),
        { where: { versionId } },
        PLAN_LINE_CEILING,
    );
    const version = await connection
        .getRepository(ctx, SalesPlanVersion)
        .findOneByOrFail({ id: versionId });
    const additive = hierarchySummableKpis(version.snapshot);
    const summable = lines.filter(line => additive.has(line.metric));
    const allocation = allocateLines(
        summable.map(line => ({
            key: String(line.id),
            parentKey: line.parentLineId === null ? null : String(line.parentLineId),
            amount: line.amount,
        })),
    );
    return new Map([...allocation].map(([key, value]) => [Number(key), value]));
}
