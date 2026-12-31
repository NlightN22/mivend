import { UserInputError } from '@vendure/core';

export interface AssignmentInput {
    territoryId: number;
    metric: string;
    amount: number;
}

export const PINNED_CODE = 'PLAN_AMOUNT_PINNED';

// One assignment per territory and KPI; amounts are whole minor units (grams for weight).
export function assertAssignments(
    items: readonly AssignmentInput[],
    metrics: ReadonlySet<string>,
): void {
    const seen = new Set<string>();
    for (const item of items) {
        if (!Number.isSafeInteger(item.amount) || item.amount < 0) {
            throw new UserInputError('Invalid amount');
        }
        if (!metrics.has(item.metric)) {
            throw new UserInputError(`The company plan has no additive KPI ${item.metric}`);
        }
        const key = `${item.territoryId}|${item.metric}`;
        if (seen.has(key)) throw new UserInputError('One assignment per territory and KPI');
        seen.add(key);
    }
}

// Information only: positive is a part of the company amount not given to a head yet, negative is a surplus.
export function assignmentTotals(
    companyAmount: number,
    amounts: readonly number[],
): { assignedToHeads: number; notAssigned: number } {
    const assigned = amounts.reduce((sum, amount) => sum + amount, 0);
    return { assignedToHeads: assigned, notAssigned: companyAmount - assigned };
}

export interface PinnedLine {
    id: number;
    kind: string;
    parentLineId: number | null;
    metric: string;
    targetAmount: number;
    amount: number;
}

// The top (department) line and the head line of a territory plan carry the assigned amount of their KPI.
export const isPinnedKind = (line: Pick<PinnedLine, 'kind' | 'parentLineId'>): boolean =>
    line.kind === 'head' || (line.kind === 'department' && line.parentLineId === null);

export type PinVerdict = 'keep' | 'set' | 'refuse';

// A pinned line may only be moved to the pinned value; an untouched line that differs is set to it.
export function pinVerdict(
    before: { targetAmount: number; amount: number },
    after: { targetAmount: number; amount: number },
    pinned: number,
): PinVerdict {
    const atPin = after.targetAmount === pinned && after.amount === pinned;
    if (atPin) return 'keep';
    const touched = before.targetAmount !== after.targetAmount || before.amount !== after.amount;
    return touched ? 'refuse' : 'set';
}
