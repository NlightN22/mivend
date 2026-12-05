import { RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { PlanBasis, PlanSnapshot } from './types';

export function insertDraftVersion(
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
    return connection.getRepository(ctx, SalesPlanVersion).save(version);
}
