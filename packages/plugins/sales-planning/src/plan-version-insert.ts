import { RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { syncPlanClosed } from './plan-closed-state';
import type { PlanBasis, PlanSnapshot } from './types';

export async function insertDraftVersion(
    connection: TransactionalConnection,
    ctx: RequestContext,
    input: {
        planId: number;
        versionNumber: number;
        basis: PlanBasis;
        justification: string | null;
        previousVersionId: number | null;
        createdByAdministratorId: string;
        snapshot: PlanSnapshot | null;
    },
): Promise<SalesPlanVersion> {
    const { snapshot, ...columns } = input;
    const version = new SalesPlanVersion({
        ...columns,
        status: 'draft',
        submittedAt: null,
        decidedBy: null,
        decidedAt: null,
    });
    version.snapshot = snapshot;
    const saved = await connection.getRepository(ctx, SalesPlanVersion).save(version);
    await syncPlanClosed(connection, ctx, input.planId);
    return saved;
}
