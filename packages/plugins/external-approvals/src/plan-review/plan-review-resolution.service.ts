import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { PlanReviewResolution } from './plan-review-body';
import { transferVerifiedSql } from './plan-review-transfers.service';

const COVERING = `('draft', 'submitted', 'approved', 'superseded')`;

const SQL = `SELECT (
        EXISTS (SELECT 1 FROM sales_plan_version v WHERE v."planId" = $1 AND v.status IN ${COVERING}
                 AND v."acknowledgedRangeChanges" @> to_jsonb($2::text))
        OR EXISTS (SELECT 1 FROM territory_transfer_request r
                    WHERE r.uuid = $2::uuid AND ${transferVerifiedSql('$1')})
    ) AS revised,
    (SELECT comment FROM sales_plan_range_dismissal WHERE "planId" = $1 AND "changeUuid" = $2::uuid) AS comment`;

// How the review of one change ended; null when Work is only told to close (the plan or the change fell away).
@Injectable()
export class PlanReviewResolutionService {
    constructor(private readonly connection: TransactionalConnection) {}

    async of(
        ctx: RequestContext,
        planId: number,
        changeUuid: string,
        reassigned: boolean,
    ): Promise<PlanReviewResolution | null> {
        const [row] = await ctxQueryBounded<{ revised: boolean; comment: string | null }>(
            this.connection,
            ctx,
            SQL,
            [planId, changeUuid],
            1,
        );
        if (row?.revised) return { resolution: 'revised' };
        if (row?.comment) return { resolution: 'not-affected', reason: row.comment };
        return reassigned ? { resolution: 'reassigned' } : null;
    }
}
