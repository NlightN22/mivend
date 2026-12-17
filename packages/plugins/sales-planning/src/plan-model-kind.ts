import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

// The kind of the planning model a plan is on (financial, territory, distribution); company and distribution plans share a null department, so the kind tells them apart.
export async function planModelKindCode(
    connection: TransactionalConnection,
    ctx: RequestContext,
    planId: number,
): Promise<string | null> {
    const rows = await ctxQueryBounded<{ code: string }>(
        connection,
        ctx,
        `SELECT k."code" FROM "sales_plan" p JOIN "planning_model" m ON m."id" = p."modelId"
           JOIN "planning_model_kind" k ON k."id" = m."kindId" WHERE p."id" = $1`,
        [planId],
        1,
    );
    return rows[0]?.code ?? null;
}
