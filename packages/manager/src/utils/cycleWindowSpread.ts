export type CycleMethod = 'expected' | 'even' | 'history';

export const MAX_WINDOW_MONTHS = 12;
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])-01$/;

// Mirrors the server's monthsBetween: first days from start to end, one to twelve months, else null.
export function monthsBetween(start: string, end: string): string[] | null {
    const a = MONTH.exec(start);
    const b = MONTH.exec(end);
    if (!a || !b) return null;
    const count = (Number(b[1]) - Number(a[1])) * 12 + Number(b[2]) - Number(a[2]) + 1;
    if (count < 1 || count > MAX_WINDOW_MONTHS) return null;
    return Array.from({ length: count }, (_, i) => {
        const index = Number(a[1]) * 12 + Number(a[2]) - 1 + i;
        return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
    });
}

// Largest remainder like the server's splitByWeights: the sum is kept, ties go to the earlier key.
export function splitByWeights(
    total: number,
    weights: ReadonlyArray<{ key: string; weight: number }>,
): Map<string, number> | null {
    const sum = weights.reduce((acc, w) => acc + BigInt(w.weight), 0n);
    if (sum === 0n) return null;
    const rows = weights.map(w => {
        const scaled = BigInt(total) * BigInt(w.weight);
        return { key: w.key, floor: scaled / sum, fraction: scaled % sum };
    });
    let left = Number(BigInt(total) - rows.reduce((acc, r) => acc + r.floor, 0n));
    const order = [...rows].sort((x, y) =>
        x.fraction === y.fraction ? (x.key < y.key ? -1 : 1) : x.fraction > y.fraction ? -1 : 1,
    );
    const extra = new Set<string>();
    for (const row of order) {
        if (left === 0) break;
        if (row.fraction === 0n) continue;
        extra.add(row.key);
        left -= 1;
    }
    return new Map(rows.map(r => [r.key, Number(r.floor) + (extra.has(r.key) ? 1 : 0)]));
}

// The history method needs a year-earlier fact that only the server reads: no client preview then.
export function spreadPreview(
    months: readonly string[],
    target: number,
    method: CycleMethod,
    expectedMonth: string | null,
): Map<string, number> | null {
    if (method === 'history' || !Number.isSafeInteger(target) || target < 0) return null;
    if (method === 'expected' && (!expectedMonth || !months.includes(expectedMonth))) return null;
    return splitByWeights(
        target,
        months.map(key => ({
            key,
            weight: method === 'even' ? 1 : key === expectedMonth ? 1 : 0,
        })),
    );
}

export interface ProgressRowInput {
    month: string;
    plan: number;
    fact: number | null;
}

export interface ProgressRow extends ProgressRowInput {
    cumulativePlan: number;
    cumulativeFact: number | null;
}

// A null fact stops the running fact total: an unreadable month is never a zero.
export function windowProgress(months: readonly ProgressRowInput[]): ProgressRow[] {
    let plan = 0;
    let fact: number | null = 0;
    return months.map(row => {
        plan += row.plan;
        fact = fact === null || row.fact === null ? null : fact + row.fact;
        return { ...row, cumulativePlan: plan, cumulativeFact: fact };
    });
}
