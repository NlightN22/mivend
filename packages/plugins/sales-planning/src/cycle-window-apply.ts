import { ForbiddenError, type RequestContext, type TransactionalConnection } from '@vendure/core';
import { withAggregateLock } from 'shared';

import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { lineAccess } from './line-scope';
import { monthlyPlans, openDraft, versionLines } from './cycle-window-plans';
import { accessOf, type PlanScope } from './sales-plan-scope.service';
import { planLockKey } from './sales-plan.service';

export interface MonthAmount {
    month: string;
    amount: number;
}

// Sets the partner line of each month's open draft to the spread, plan by plan under the plan lock in id order; approved and submitted revisions are never touched.
export async function applySpreadToDrafts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    scope: PlanScope,
    key: { territoryId: number; partnerUuid: string; metric: string },
    spread: readonly MonthAmount[],
): Promise<void> {
    const plans = await monthlyPlans(
        connection,
        ctx,
        key.territoryId,
        spread.map(row => row.month),
    );
    const ordered = spread
        .filter(row => plans.has(row.month))
        .sort((a, b) => (plans.get(a.month)!.id as number) - (plans.get(b.month)!.id as number));
    for (const row of ordered) {
        const plan = plans.get(row.month)!;
        await withAggregateLock(connection, ctx, planLockKey(plan.id as number), async txCtx => {
            const draft = await openDraft(connection, txCtx, plan.id as number);
            if (!draft) return;
            const lines = await versionLines(connection, txCtx, draft.id as number);
            const line = lines.find(
                l =>
                    l.kind === 'partner' &&
                    l.subjectId === key.partnerUuid &&
                    l.metric === key.metric,
            );
            if (!line) return;
            const access = lineAccess(
                lines.map(l => ({
                    id: l.id as number,
                    parentLineId: l.parentLineId,
                    kind: l.kind,
                    subjectId: l.subjectId,
                })),
                accessOf(scope, plan),
            );
            if (!access.writable.has(line.id as number)) throw new ForbiddenError();
            line.targetAmount = row.amount;
            line.amount = row.amount;
            await connection.getRepository(txCtx, SalesPlanLine).save(line);
        });
    }
}
