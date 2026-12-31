import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { SalesPlanCompanyAssignment } from '../entities/sales-plan-company-assignment.entity';

const CEILING = 5_000;

// A revision of a company plan starts from the assignments of its source.
export async function copyAssignments(
    connection: TransactionalConnection,
    ctx: RequestContext,
    fromVersionId: number,
    toVersionId: number,
): Promise<void> {
    const repo = connection.getRepository(ctx, SalesPlanCompanyAssignment);
    const rows = await findBounded(repo, { where: { versionId: fromVersionId } }, CEILING);
    if (rows.length === 0) return;
    await repo.save(
        rows.map(
            row =>
                new SalesPlanCompanyAssignment({
                    versionId: toVersionId,
                    territoryId: row.territoryId,
                    metric: row.metric,
                    amount: row.amount,
                }),
        ),
        { chunk: 1000 },
    );
}
