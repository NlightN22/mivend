import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { SalesPlanAllocation } from './entities/sales-plan-allocation.entity';
import { PLAN_LINE_CEILING } from './types';

// A revision starts from the allocations of its source; keys are the source line ids as strings.
export async function copyAllocations(
    connection: TransactionalConnection,
    ctx: RequestContext,
    fromVersionId: number,
    toVersionId: number,
    idByKey: ReadonlyMap<string, number>,
): Promise<void> {
    const repo = connection.getRepository(ctx, SalesPlanAllocation);
    const rows = await findBounded(
        repo,
        { where: { versionId: fromVersionId } },
        PLAN_LINE_CEILING,
    );
    const copies = rows.flatMap(row => {
        const parentLineId = idByKey.get(String(row.parentLineId));
        if (parentLineId === undefined) return [];
        return [
            new SalesPlanAllocation({
                versionId: toVersionId,
                parentLineId,
                method: row.method,
                historyBasis: row.historyBasis,
                historyFrom: row.historyFrom,
                historyTo: row.historyTo,
                reserveAmount: row.reserveAmount,
            }),
        ];
    });
    if (copies.length > 0) await repo.save(copies, { chunk: 1000 });
}
