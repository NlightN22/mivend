import type { CompanyAssignment, CompanyAssignmentInput } from '../api/salesPlanAssignments';

export const assignmentKey = (territoryId: string, metric: string): string =>
    `${territoryId}|${metric}`;

export function amountsByCell(rows: CompanyAssignment[]): Record<string, number> {
    const cells: Record<string, number> = {};
    for (const row of rows) cells[assignmentKey(row.territoryId, row.metric)] = Number(row.amount);
    return cells;
}

// Empty cells are not sent; null means a typed cell the unit cannot parse.
export function buildAssignmentItems(
    territoryIds: string[],
    metrics: string[],
    typed: Record<string, string>,
    parse: (metric: string, text: string) => number | null,
): CompanyAssignmentInput[] | null {
    const items: CompanyAssignmentInput[] = [];
    for (const territoryId of territoryIds) {
        for (const metric of metrics) {
            const text = (typed[assignmentKey(territoryId, metric)] ?? '').trim();
            if (text === '') continue;
            const amount = parse(metric, text);
            if (amount === null) return null;
            items.push({ territoryId, metric, amount });
        }
    }
    return items;
}

export function sumAssigned(
    cells: Record<string, number>,
    territoryIds: string[],
    metric: string,
): number {
    return territoryIds.reduce((sum, id) => sum + (cells[assignmentKey(id, metric)] ?? 0), 0);
}

// The sum of the root lines of one KPI; null when a full page may hide more roots.
export function rootsTotal(roots: { amount: unknown }[], page: number): number | null {
    return roots.length >= page ? null : roots.reduce((sum, line) => sum + Number(line.amount), 0);
}
