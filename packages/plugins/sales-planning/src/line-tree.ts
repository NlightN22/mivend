import { LINE_KINDS, PLAN_LINE_CEILING, type PlanLineKind } from './types';

export interface LineDraft {
    key: string;
    parentKey: string | null;
    kind: PlanLineKind;
    subjectId: string;
    metric: string;
    targetAmount: number;
    proposalAmount: number | null;
    amount: number;
}

export interface LineAllocation {
    allocated: number;
    // Negative when the children together exceed the line.
    remainder: number;
}

const ALLOWED_CHILD_KINDS: Record<PlanLineKind, readonly PlanLineKind[]> = {
    department: ['department', 'manager'],
    manager: ['customer'],
    customer: ['brand'],
    brand: [],
};

const isMinorUnits = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;

// Throws on the first structural defect; the tree is checked before anything is written.
export function validateLineTree(lines: readonly LineDraft[]): void {
    if (lines.length > PLAN_LINE_CEILING) throw new Error('The plan has too many lines');
    const byKey = new Map<string, LineDraft>();
    for (const line of lines) {
        if (!LINE_KINDS.includes(line.kind)) throw new Error(`Unknown line kind ${line.kind}`);
        if (byKey.has(line.key)) throw new Error(`Duplicate line key ${line.key}`);
        for (const value of [line.targetAmount, line.amount]) {
            if (!isMinorUnits(value)) throw new Error(`Line ${line.key} has an invalid amount`);
        }
        if (line.proposalAmount !== null && !isMinorUnits(line.proposalAmount)) {
            throw new Error(`Line ${line.key} has an invalid proposal`);
        }
        byKey.set(line.key, line);
    }
    const siblings = new Set<string>();
    for (const line of lines) {
        const parent = line.parentKey === null ? null : byKey.get(line.parentKey);
        if (line.parentKey !== null && !parent) {
            throw new Error(`Line ${line.key} refers to an unknown parent`);
        }
        if (parent) {
            if (!ALLOWED_CHILD_KINDS[parent.kind].includes(line.kind)) {
                throw new Error(`A ${line.kind} line cannot sit under a ${parent.kind} line`);
            }
            if (parent.metric !== line.metric) {
                throw new Error(`Line ${line.key} has another metric than its parent`);
            }
        } else if (line.kind !== 'department') {
            throw new Error(`Line ${line.key} must be a department line at the top`);
        }
        const identity = [line.parentKey, line.kind, line.subjectId, line.metric].join('|');
        if (siblings.has(identity)) throw new Error(`Line ${line.key} repeats a sibling`);
        siblings.add(identity);
    }
    assertNoCycle(byKey);
}

function assertNoCycle(byKey: Map<string, LineDraft>): void {
    for (const start of byKey.values()) {
        const seen = new Set<string>([start.key]);
        for (let at = start.parentKey; at !== null; at = byKey.get(at)?.parentKey ?? null) {
            if (seen.has(at)) throw new Error(`Line ${start.key} is part of a cycle`);
            seen.add(at);
        }
    }
}

// Children are summed for additive measures only; the caller passes the lines of such measures.
export function allocateLines(
    lines: readonly { key: string; parentKey: string | null; amount: number }[],
): Map<string, LineAllocation> {
    const allocated = new Map<string, number>();
    for (const line of lines) {
        if (line.parentKey !== null) {
            allocated.set(line.parentKey, (allocated.get(line.parentKey) ?? 0) + line.amount);
        }
    }
    return new Map(
        lines.map(line => {
            const sum = allocated.get(line.key) ?? 0;
            return [line.key, { allocated: sum, remainder: line.amount - sum }];
        }),
    );
}

// Parents before children, so a parent row exists when its child is inserted.
export function orderParentsFirst<T extends { key: string; parentKey: string | null }>(
    lines: readonly T[],
): T[] {
    const children = new Map<string | null, T[]>();
    for (const line of lines) {
        children.set(line.parentKey, [...(children.get(line.parentKey) ?? []), line]);
    }
    const ordered: T[] = [];
    const visit = (parent: string | null): void => {
        for (const line of children.get(parent) ?? []) {
            ordered.push(line);
            visit(line.key);
        }
    };
    visit(null);
    return ordered;
}
