import type { InitialCredit } from './partner-credit-init';

export interface RecomputedCredit extends InitialCredit {
    keptHigher: boolean;
}

// The recompute only removes what a non-credit contract added: a figure is never raised, and an empty one stays empty.
export function lowerOnlyCredit(stored: InitialCredit, computed: InitialCredit): RecomputedCredit {
    const raisesAmount = isAbove(computed.amount, stored.amount);
    const raisesTerm = isAbove(computed.termDays, stored.termDays);
    return {
        amount: raisesAmount ? stored.amount : computed.amount,
        termDays: raisesTerm ? stored.termDays : computed.termDays,
        keptHigher: raisesAmount || raisesTerm,
    };
}

function isAbove(next: string | number | null, current: string | number | null): boolean {
    return next !== null && (current === null || Number(next) > Number(current));
}

export function sameCredit(a: InitialCredit, b: InitialCredit): boolean {
    const amount = (v: string | null): number | null => (v === null ? null : Number(v));
    return amount(a.amount) === amount(b.amount) && a.termDays === b.termDays;
}
