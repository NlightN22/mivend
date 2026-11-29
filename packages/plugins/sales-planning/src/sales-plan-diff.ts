import type { PlanLineKind } from './types';

export interface DiffLine {
    id: number;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId: string;
    metric: string;
    amount: number;
}

export interface DiffRow {
    lineId: number;
    kind: DiffLine['kind'];
    subjectId: string;
    metric: string;
    before: number | null;
    after: number | null;
}

// Revisions copy their lines under new ids, so a line is identified by its path of kind, subject and metric.
function identities(lines: readonly DiffLine[]): Map<string, DiffLine> {
    const byId = new Map(lines.map(line => [line.id, line]));
    const memo = new Map<number, string>();
    const identity = (line: DiffLine): string => {
        const known = memo.get(line.id);
        if (known) return known;
        const parent = line.parentLineId === null ? undefined : byId.get(line.parentLineId);
        const own = `${line.kind}|${line.subjectId}|${line.metric}`;
        const path = parent ? `${identity(parent)}/${own}` : own;
        memo.set(line.id, path);
        return path;
    };
    return new Map(lines.map(line => [identity(line), line]));
}

export function diffLines(from: readonly DiffLine[], to: readonly DiffLine[]): DiffRow[] {
    const before = identities(from);
    const after = identities(to);
    const rows: DiffRow[] = [];
    for (const [path, line] of after) {
        const previous = before.get(path);
        if (previous?.amount === line.amount) continue;
        rows.push({
            lineId: line.id,
            kind: line.kind,
            subjectId: line.subjectId,
            metric: line.metric,
            before: previous?.amount ?? null,
            after: line.amount,
        });
    }
    for (const [path, line] of before) {
        if (after.has(path)) continue;
        rows.push({
            lineId: line.id,
            kind: line.kind,
            subjectId: line.subjectId,
            metric: line.metric,
            before: line.amount,
            after: null,
        });
    }
    return rows;
}
