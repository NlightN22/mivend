import { RequestContext, TransactionalConnection } from '@vendure/core';
import { GraphQLError } from 'graphql';
import { ctxQuery, withAggregateLock } from 'shared';

export const SALES_PLAN_PERIOD_OVERLAP = 'SALES_PLAN_PERIOD_OVERLAP';

export const territoryPeriodLockKey = (territoryId: number): string =>
    `sales-territory-period:${territoryId}`;

export interface OverlappedPlan {
    planId: number;
    number: string;
    periodStart: string;
    periodEnd: string;
}

// The caller adds the plan id for the portal link only when it may open that plan.
export class PlanPeriodOverlapError extends GraphQLError {
    constructor(
        readonly plan: OverlappedPlan,
        showPlanId = false,
    ) {
        super(
            `Plan ${plan.number} (${plan.periodStart} - ${plan.periodEnd}) of the territory already covers part of this period: create a revision of it instead`,
            {
                extensions: {
                    code: SALES_PLAN_PERIOD_OVERLAP,
                    planNumber: plan.number,
                    periodStart: plan.periodStart,
                    periodEnd: plan.periodEnd,
                    ...(showPlanId ? { planId: String(plan.planId) } : {}),
                },
            },
        );
    }
}

// Live: a version is open or approved, or the latest one waits to be reworked. Withdrawn, rejected and cancelled are not.
const OVERLAP_SQL = `
    SELECT p."id" AS "planId", p."number", p."periodStart"::text AS "periodStart", p."periodEnd"::text AS "periodEnd"
      FROM "sales_plan" p
     WHERE p."territoryId" = $1 AND p."periodStart" <= $3::date AND p."periodEnd" >= $2::date
       AND ($4::int IS NULL OR p."id" <> $4::int)
       AND (EXISTS (SELECT 1 FROM "sales_plan_version" v
                     WHERE v."planId" = p."id" AND v."status" IN ('draft', 'submitted', 'approved'))
            OR (SELECT v."status" FROM "sales_plan_version" v WHERE v."planId" = p."id"
                 ORDER BY v."versionNumber" DESC LIMIT 1) = 'returned')
     ORDER BY p."periodStart", p."id"
     LIMIT 1`;

// Every path that makes a territory plan live (creating one, reviving a closed one) goes through this lock and check.
export async function claimTerritoryPeriod(
    connection: TransactionalConnection,
    txCtx: RequestContext,
    claim: { territoryId: number; from: string; to: string; ownPlanId?: number },
): Promise<void> {
    await withAggregateLock(
        connection,
        txCtx,
        territoryPeriodLockKey(claim.territoryId),
        async lockCtx => {
            const [other] = await ctxQuery<OverlappedPlan[]>(connection, lockCtx, OVERLAP_SQL, [
                claim.territoryId,
                claim.from,
                claim.to,
                claim.ownPlanId ?? null,
            ]);
            if (other) throw new PlanPeriodOverlapError(other);
        },
    );
}
