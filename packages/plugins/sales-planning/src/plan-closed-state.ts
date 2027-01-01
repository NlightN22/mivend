import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { ctxQuery } from 'shared';

// Closed: no open or approved version and the latest one is not waiting to be reworked; a closed company plan frees its month.
const SYNC_SQL = `
    UPDATE "sales_plan" p SET "closed" = NOT (
        EXISTS (SELECT 1 FROM "sales_plan_version" v
                 WHERE v."planId" = p."id" AND v."status" IN ('draft', 'submitted', 'approved'))
        OR (SELECT v."status" FROM "sales_plan_version" v WHERE v."planId" = p."id"
             ORDER BY v."versionNumber" DESC LIMIT 1) = 'returned')
     WHERE p."id" = $1`;

// Called in the transaction of every version status change, so the unique index of live plans never lags.
export async function syncPlanClosed(
    connection: TransactionalConnection,
    ctx: RequestContext,
    planId: number,
): Promise<void> {
    await ctxQuery(connection, ctx, SYNC_SQL, [planId]);
}

// Reviving a closed company plan beside a live one of the month hits the live-plan index.
export async function reviveOrThrow<T>(revive: () => Promise<T>): Promise<T> {
    try {
        return await revive();
    } catch (error) {
        const e = (error as { driverError?: { code?: string }; code?: string } | null) ?? {};
        if ((e.driverError?.code ?? e.code) === '23505') {
            throw new UserInputError('The model already has a plan for this month');
        }
        throw error;
    }
}
