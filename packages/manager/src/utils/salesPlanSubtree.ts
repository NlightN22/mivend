import type { SalesPlanLine } from '../api/salesPlans';

export interface ChildRow {
    // The line id for a stored child, a generated key for one added in the editor.
    key: string;
    stored: boolean;
    subjectId: string;
    name: string;
    amount: number;
}

export interface LineInputDraft {
    key: string;
    parentKey: string | null;
    kind: string;
    subjectId: string;
    metric: string;
    targetAmount: number;
    proposalAmount: number | null;
    amount: number;
}

const num = (value: unknown): number => Number(value);

export function childRows(subtree: SalesPlanLine[], parentLineId: string): ChildRow[] {
    return subtree
        .filter(line => line.parentLineId === parentLineId)
        .map(line => ({
            key: line.id,
            stored: true,
            subjectId: line.subjectId,
            name: line.subjectName ?? line.subjectId,
            amount: num(line.amount),
        }));
}

// The whole subtree goes back: stored children keep their numbers and everything below them, a removed
// child takes its descendants along, an added one starts at zero under the parent.
export function replacementLines(
    subtree: SalesPlanLine[],
    parentLineId: string,
    rows: ChildRow[],
    kind: string,
    metric: string,
): LineInputDraft[] {
    const kept = new Set(rows.filter(r => r.stored).map(r => r.key));
    const childOf = new Map(subtree.map(line => [line.id, line.parentLineId]));
    const survives = (id: string): boolean => {
        let current: string | null = id;
        for (let hops = 0; current !== null && hops <= subtree.length; hops += 1) {
            const parent: string | null = childOf.get(current) ?? null;
            if (parent === parentLineId) return kept.has(current);
            current = parent;
        }
        return false;
    };
    const amountOf = new Map(rows.map(r => [r.key, r.amount]));
    const out: LineInputDraft[] = [];
    for (const line of subtree) {
        if (!survives(line.id)) continue;
        const direct = line.parentLineId === parentLineId;
        const edited = direct ? amountOf.get(line.id) : undefined;
        out.push({
            key: line.id,
            parentKey: direct ? null : line.parentLineId,
            kind: line.kind,
            subjectId: line.subjectId,
            metric: line.metric,
            targetAmount: edited ?? num(line.targetAmount),
            proposalAmount: line.proposalAmount === null ? null : num(line.proposalAmount),
            amount: edited ?? num(line.amount),
        });
    }
    for (const row of rows.filter(r => !r.stored)) {
        out.push({
            key: row.key,
            parentKey: null,
            kind,
            subjectId: row.subjectId,
            metric,
            targetAmount: row.amount,
            proposalAmount: null,
            amount: row.amount,
        });
    }
    return out;
}
