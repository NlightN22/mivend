import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { findBounded } from 'shared';

import { SalesPlanAllocation } from './entities/sales-plan-allocation.entity';
import { SalesPlanLine } from './entities/sales-plan-line.entity';
import { insertLevels } from './line-writer';
import { PLAN_LINE_CEILING } from './types';

// A line is the same line after a rewrite when its chain of kind, subject and metric is the same.
function pathsOf(lines: readonly SalesPlanLine[]): Map<number, string> {
    const byId = new Map(lines.map(line => [line.id as number, line]));
    const paths = new Map<number, string>();
    const pathOf = (line: SalesPlanLine): string => {
        const known = paths.get(line.id as number);
        if (known !== undefined) return known;
        const parent = line.parentLineId === null ? undefined : byId.get(line.parentLineId);
        const own = `${line.kind}:${line.subjectId}:${line.metric}`;
        const path = parent ? `${pathOf(parent)}/${own}` : own;
        paths.set(line.id as number, path);
        return path;
    };
    for (const line of lines) pathOf(line);
    return paths;
}

// Replaces every line of a version; stored reserves and methods follow the lines that are still there.
export async function rewriteLines(
    connection: TransactionalConnection,
    ctx: RequestContext,
    versionId: number,
    drafts: Parameters<typeof insertLevels>[2],
): Promise<void> {
    const lines = connection.getRepository(ctx, SalesPlanLine);
    const store = connection.getRepository(ctx, SalesPlanAllocation);
    const load = (): Promise<SalesPlanLine[]> =>
        findBounded(lines, { where: { versionId } }, PLAN_LINE_CEILING);
    const kept = await findBounded(store, { where: { versionId } }, PLAN_LINE_CEILING);
    const before = kept.length > 0 ? pathsOf(await load()) : new Map<number, string>();
    await lines.delete({ versionId });
    await insertLevels(lines, versionId, drafts);
    if (kept.length === 0) return;
    const after = new Map([...pathsOf(await load())].map(([id, path]) => [path, id]));
    const carried = kept.flatMap(row => {
        const parentLineId = after.get(before.get(row.parentLineId) ?? '');
        if (parentLineId === undefined) return [];
        return [
            new SalesPlanAllocation({
                versionId,
                parentLineId,
                method: row.method,
                historyBasis: row.historyBasis,
                historyFrom: row.historyFrom,
                historyTo: row.historyTo,
                reserveAmount: row.reserveAmount,
            }),
        ];
    });
    if (carried.length > 0) await store.save(carried, { chunk: 1000 });
}
