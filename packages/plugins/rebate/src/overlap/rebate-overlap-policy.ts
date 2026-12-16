import { amountFor } from '../rebate-scale';

export const OVERLAP_MODES = ['largest-benefit', 'stacking', 'priority', 'cap'] as const;
export type OverlapMode = (typeof OVERLAP_MODES)[number];

export interface OverlapPolicy {
    mode: OverlapMode;
    // Ceiling of the total rate on the overlapping turnover; required by the cap mode, optional elsewhere.
    capPercent: number | null;
    // Document keys, first wins; the documents not listed follow by number.
    priority: string[];
}

// A document of the set: the cumulative amount its own terms pay and the turnover that amount is based on; null is unknown.
export interface OverlapTarget {
    key: string;
    number: string;
    amount: number | null;
    base: number | null;
}

export interface OverlapEntry {
    key: string;
    number: string;
    target: number;
    share: number;
}

export interface OverlapOutcome {
    entries: OverlapEntry[];
    capAmount: number | null;
}

export const documentKey = (kind: string, uuid: string): string => `${kind}:${uuid}`;

const byNumber = (a: OverlapTarget, b: OverlapTarget): number =>
    a.number.localeCompare(b.number, 'en', { numeric: true });

function winnerShares(order: OverlapTarget[], mode: OverlapMode): Map<string, number> {
    const shares = new Map<string, number>();
    const winner =
        mode === 'largest-benefit'
            ? order.reduce((best, t) => ((t.amount ?? 0) > (best.amount ?? 0) ? t : best))
            : order.find(t => (t.amount ?? 0) > 0);
    for (const t of order) shares.set(t.key, t === winner ? (t.amount ?? 0) : 0);
    return shares;
}

// The total is cut to the cap in proportion to the shares; the rounding remainder goes one unit each in document order.
function capShares(order: OverlapTarget[], shares: Map<string, number>, cap: number): void {
    const total = [...shares.values()].reduce((a, b) => a + b, 0);
    if (total <= cap) return;
    let left = cap;
    for (const t of order) {
        const cut = Math.floor(((shares.get(t.key) ?? 0) * cap) / total);
        shares.set(t.key, cut);
        left -= cut;
    }
    for (const t of order) {
        if (left === 0) break;
        if ((shares.get(t.key) ?? 0) > 0) {
            shares.set(t.key, (shares.get(t.key) ?? 0) + 1);
            left -= 1;
        }
    }
}

// Null when any amount is unknown: nobody can be told to win or to give way without knowing the others.
export function applyOverlapPolicy(
    policy: OverlapPolicy,
    targets: OverlapTarget[],
): OverlapOutcome | null {
    if (targets.some(t => t.amount === null || t.base === null)) return null;
    const sorted = [...targets].sort(byNumber);
    const listed = policy.priority
        .map(key => sorted.find(t => t.key === key))
        .filter((t): t is OverlapTarget => t !== undefined);
    const order =
        policy.mode === 'priority'
            ? [...listed, ...sorted.filter(t => !listed.includes(t))]
            : sorted;
    const shares =
        policy.mode === 'largest-benefit' || policy.mode === 'priority'
            ? winnerShares(order, policy.mode)
            : new Map(order.map(t => [t.key, t.amount ?? 0]));
    const capAmount =
        policy.capPercent === null
            ? null
            : amountFor(Math.max(...targets.map(t => t.base ?? 0)), policy.capPercent);
    if (capAmount !== null) capShares(order, shares, capAmount);
    return {
        capAmount,
        entries: sorted.map(t => ({
            key: t.key,
            number: t.number,
            target: t.amount ?? 0,
            share: shares.get(t.key) ?? 0,
        })),
    };
}

// What the set can pay at most in total; null when any document has no known maximum.
export function totalPayout(amounts: Array<number | null>): number | null {
    return amounts.some(a => a === null) ? null : amounts.reduce<number>((a, b) => a + (b ?? 0), 0);
}
