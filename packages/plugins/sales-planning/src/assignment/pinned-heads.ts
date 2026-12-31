import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { GraphQLError } from 'graphql';
import { ctxQueryBounded, findBounded } from 'shared';
import type { Repository } from 'typeorm';

import { COMPANY_MODEL_KIND } from '../company-plan-rules';
import type { SalesPlanLine } from '../entities/sales-plan-line.entity';
import { PLAN_LINE_CEILING } from '../types';
import { PINNED_CODE, isPinnedKind, pinVerdict } from './company-assignment-rules';

const CEILING = 500;

export type LineAmounts = ReadonlyMap<number, { targetAmount: number; amount: number }>;

export const amountsOf = (lines: readonly SalesPlanLine[]): LineAmounts =>
    new Map(lines.map(l => [l.id as number, { targetAmount: l.targetAmount, amount: l.amount }]));

// KPI -> amount given to the head of the territory by the approved company plan of exactly this month.
export async function pinnedAmounts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    plan: { territoryId: number | null; periodStart: string; periodEnd: string },
): Promise<Map<string, number>> {
    if (plan.territoryId === null) return new Map();
    const rows = await ctxQueryBounded<{ metric: string; amount: string }>(
        connection,
        ctx,
        `SELECT a."metric", SUM(a."amount")::text AS "amount"
           FROM "sales_plan" p
           JOIN "planning_model" m ON m."id" = p."modelId"
           JOIN "planning_model_kind" k ON k."id" = m."kindId" AND k."code" = $4
           JOIN "sales_plan_version" v ON v."id" = p."effectiveVersionId" AND v."status" = 'approved'
           JOIN "sales_plan_company_assignment" a ON a."versionId" = v."id" AND a."territoryId" = $3
          WHERE p."periodStart" = $1 AND p."periodEnd" = $2
          GROUP BY a."metric"`,
        [plan.periodStart, plan.periodEnd, plan.territoryId, COMPANY_MODEL_KIND],
        CEILING,
    );
    return new Map(rows.map(row => [row.metric, Number(row.amount)]));
}

// After a draft write: the pinned lines are refused a change and set to the assigned amount when they differ.
export async function enforcePins(
    connection: TransactionalConnection,
    ctx: RequestContext,
    plan: { territoryId: number | null; periodStart: string; periodEnd: string },
    versionId: number,
    before: LineAmounts,
    locked: ReadonlySet<number>,
    repo: Repository<SalesPlanLine>,
): Promise<void> {
    const pins = await pinnedAmounts(connection, ctx, plan);
    if (pins.size === 0) return;
    const lines = await findBounded(repo, { where: { versionId } }, PLAN_LINE_CEILING);
    const fix: SalesPlanLine[] = [];
    for (const line of lines) {
        const pinned = pins.get(line.metric);
        const was = before.get(line.id as number);
        if (pinned === undefined || !isPinnedKind(line) || !was) continue;
        const verdict = pinVerdict(was, line, pinned);
        if (verdict === 'refuse') {
            throw new GraphQLError(
                'The amount assigned from the company plan cannot be changed here; it changes with a new edition of the company plan',
                { extensions: { code: PINNED_CODE } },
            );
        }
        if (verdict === 'set' && !locked.has(line.id as number)) {
            line.targetAmount = pinned;
            line.amount = pinned;
            fix.push(line);
        }
    }
    if (fix.length > 0) await repo.save(fix, { chunk: 1000 });
}
