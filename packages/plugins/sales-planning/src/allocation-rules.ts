export const ALLOCATION_METHODS = ['manual', 'even', 'weights', 'history', 'seasonality'] as const;
export type AllocationMethod = (typeof ALLOCATION_METHODS)[number];

export type AllocationErrorCode =
    | 'RESERVE_EXCEEDS_AMOUNT'
    | 'NO_CHILDREN'
    | 'NO_BASIS'
    | 'INVALID_WEIGHT'
    | 'MANUAL_EXCEEDS_AMOUNT';

export class AllocationError extends Error {
    constructor(readonly code: AllocationErrorCode) {
        super(code);
    }
}

export interface AllocationChild {
    key: string;
    weight: number;
}

// Largest remainder: floor shares first, then one minor unit each to the biggest fractions, ties by key.
export function splitByWeights(
    distributable: number,
    children: readonly AllocationChild[],
): Map<string, number> {
    if (children.length === 0) throw new AllocationError('NO_CHILDREN');
    for (const child of children) {
        if (!Number.isSafeInteger(child.weight) || child.weight < 0) {
            throw new AllocationError('INVALID_WEIGHT');
        }
    }
    const sum = children.reduce((total, child) => total + BigInt(child.weight), 0n);
    if (sum === 0n) throw new AllocationError('NO_BASIS');
    const total = BigInt(distributable);
    const rows = children.map(child => {
        const scaled = total * BigInt(child.weight);
        return { key: child.key, floor: scaled / sum, fraction: scaled % sum };
    });
    let left = Number(total - rows.reduce((acc, row) => acc + row.floor, 0n));
    const order = [...rows].sort((a, b) =>
        a.fraction === b.fraction ? (a.key < b.key ? -1 : 1) : a.fraction > b.fraction ? -1 : 1,
    );
    const extra = new Set<string>();
    for (const row of order) {
        if (left === 0) break;
        if (row.fraction === 0n) continue;
        extra.add(row.key);
        left -= 1;
    }
    return new Map(rows.map(row => [row.key, Number(row.floor) + (extra.has(row.key) ? 1 : 0)]));
}

export interface AllocationInput {
    method: AllocationMethod;
    amount: number;
    reserve: number;
    children: readonly string[];
    // weights, history and seasonality: one figure per child; manual: the amounts typed.
    figures: ReadonlyMap<string, number>;
}

export interface AllocationResult {
    amounts: Map<string, number>;
    reserve: number;
    // amount - children - reserve; zero for every computed method.
    remainder: number;
}

export function computeAllocation(input: AllocationInput): AllocationResult {
    if (!Number.isSafeInteger(input.reserve) || input.reserve < 0) {
        throw new AllocationError('RESERVE_EXCEEDS_AMOUNT');
    }
    if (input.reserve > input.amount) throw new AllocationError('RESERVE_EXCEEDS_AMOUNT');
    if (input.children.length === 0) throw new AllocationError('NO_CHILDREN');
    let amounts: Map<string, number>;
    if (input.method === 'manual') {
        amounts = new Map(input.children.map(key => [key, input.figures.get(key) ?? 0]));
    } else {
        const weighted = input.children.map(key => ({
            key,
            weight: input.method === 'even' ? 1 : (input.figures.get(key) ?? 0),
        }));
        amounts = splitByWeights(input.amount - input.reserve, weighted);
    }
    const given = [...amounts.values()].reduce((a, v) => a + v, 0);
    if (input.method === 'manual' && given + input.reserve > input.amount) {
        throw new AllocationError('MANUAL_EXCEEDS_AMOUNT');
    }
    return { amounts, reserve: input.reserve, remainder: input.amount - given - input.reserve };
}

export interface ReconcileLine {
    id: number;
    parentLineId: number | null;
    amount: number;
    metric: string;
}

export interface ReconcileBreak {
    lineId: number;
    // Positive: not distributed; negative: over distributed; reserve without permission reports its whole amount.
    remainder: number;
    reason: 'UNRECONCILED' | 'RESERVE_NOT_ALLOWED';
}

// A line with children must equal its children plus the stored reserve; only additive measures are checked.
export function reconciliationBreaks(
    lines: readonly ReconcileLine[],
    scope: ReadonlySet<number>,
    reserves: ReadonlyMap<number, number>,
    additive: ReadonlySet<string>,
    reserveAllowed: boolean,
): ReconcileBreak[] {
    const sums = new Map<number, number>();
    for (const line of lines) {
        if (line.parentLineId !== null) {
            sums.set(line.parentLineId, (sums.get(line.parentLineId) ?? 0) + line.amount);
        }
    }
    const result: ReconcileBreak[] = [];
    for (const line of lines) {
        if (!scope.has(line.id) || !additive.has(line.metric) || !sums.has(line.id)) continue;
        const reserve = reserves.get(line.id) ?? 0;
        if (reserve > 0 && !reserveAllowed) {
            result.push({ lineId: line.id, remainder: reserve, reason: 'RESERVE_NOT_ALLOWED' });
            continue;
        }
        const remainder = line.amount - (sums.get(line.id) as number) - reserve;
        if (remainder !== 0) result.push({ lineId: line.id, remainder, reason: 'UNRECONCILED' });
    }
    return result;
}

// The same calendar days one year earlier; 29 February falls back to 28 February.
export function sameDaysLastYear(iso: string): string {
    const [year, month, day] = iso.split('-').map(Number);
    const last = new Date(Date.UTC(year - 1, month, 0)).getUTCDate();
    return `${year - 1}-${String(month).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
}
