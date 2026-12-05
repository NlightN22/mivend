import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { RangeChangeSummary } from '@mivend/plugin-territories';
import { ctxQueryBounded } from 'shared';

// A change a plan still has to answer: a product range change, or (with `transfer`) an approved territory transfer,
// where the named territory is the other side of the move.
export interface PendingPlanChange extends RangeChangeSummary {
    transfer?: 'in' | 'out';
}

const CEILING = 50_000;

// A revision of the plan whose first part went up after the transfer was decided; `r` is the transfer.
export const transferVerifiedSql = (planId: string): string =>
    `EXISTS (SELECT 1 FROM sales_plan_version v
           WHERE v."planId" = ${planId} AND v.status IN ('draft', 'submitted', 'approved', 'superseded')
             AND (SELECT min(pt."createdAt") FROM sales_plan_part pt
                   WHERE pt."versionId" = v.id) > r."decidedAt")`;

// An approved transfer that reaches into the plan period, until a revision verifies it or this plan dismisses it.
// The first part submission verifies it; the part's createdAt survives resubmits, the version's submittedAt comes only at the end.
const PENDING = (join: string, planFilter: string): string => `FROM sales_plan p
    JOIN territory_transfer_request r ON r.status = 'approved'
     AND (r."fromTerritoryId" = p."territoryId" OR r."toTerritoryId" = p."territoryId")
     AND r."effectiveDate" <= p."periodEnd"
    ${join}
    WHERE p."effectiveVersionId" IS NOT NULL ${planFilter}
      AND NOT EXISTS (SELECT 1 FROM sales_plan_range_dismissal dm
            WHERE dm."planId" = p.id AND dm."changeUuid" = r.uuid)
      AND NOT ${transferVerifiedSql('p.id')}`;

const OTHER_SIDE = `JOIN territory other ON other.id =
    CASE WHEN r."toTerritoryId" = p."territoryId" THEN r."fromTerritoryId" ELSE r."toTerritoryId" END`;

@Injectable()
export class SalesPlanTransferReviewService {
    constructor(private readonly connection: TransactionalConnection) {}

    pending(ctx: RequestContext, planId: number): Promise<PendingPlanChange[]> {
        return ctxQueryBounded<PendingPlanChange>(
            this.connection,
            ctx,
            `SELECT r.uuid, other.id AS "productTerritoryId", other.name AS "productTerritoryName",
                    r."effectiveDate"::text AS "effectiveFrom", r."decidedAt" AS "recordedAt",
                    CASE WHEN r.kind = 'product' THEN (r."productMove"->>'affectedCustomers')::int
                         ELSE jsonb_array_length(r.counterparties) END AS customers,
                    COALESCE(jsonb_array_length(r."productMove"->'productIds'), 0) AS products,
                    CASE WHEN r."toTerritoryId" = p."territoryId" THEN 'in' ELSE 'out' END AS transfer
             ${PENDING(OTHER_SIDE, 'AND p.id = $1')}
             ORDER BY r.id`,
            [planId],
            CEILING,
        );
    }

    candidatePlanIds(ctx: RequestContext): Promise<Array<{ id: number }>> {
        return ctxQueryBounded<{ id: number }>(
            this.connection,
            ctx,
            `SELECT DISTINCT p.id ${PENDING('', '')}`,
            [],
            CEILING,
        );
    }
}
