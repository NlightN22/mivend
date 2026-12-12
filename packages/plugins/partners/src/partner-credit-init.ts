export interface InitContract {
    creditLimit: string | null;
    debtDaysLimit: number | null;
    isActive: boolean;
    controlledIndividually: boolean | null;
    isMain: boolean;
}

export interface InitialCredit {
    amount: string | null;
    termDays: number | null;
}

export const INITIAL_TERM_CEILING_DAYS = 180;

const NUMERIC = /^([0-9]+)(?:\.([0-9]+))?$/;

// Whole minor units without floats; a third decimal rounds half up, like the cap check's cents.
function minorOf(value: string | null): bigint {
    const match = value === null ? null : NUMERIC.exec(value);
    if (!match) return 0n;
    const [, whole, fraction = ''] = match;
    const cents = BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, '0'));
    return fraction.length > 2 && fraction.charCodeAt(2) >= 53 ? cents + 1n : cents;
}

function formatMinor(minor: bigint): string {
    const cents = (minor % 100n).toString().padStart(2, '0');
    return `${minor / 100n}.${cents}`;
}

// Same sets as the cap check; an uncomputable figure stays null (no zero invented).
// A largest main term above the ceiling is placeholder data: the term stays null, not the largest smaller one.
export function initialPartnerCredit(contracts: InitContract[]): InitialCredit {
    const limit = contracts
        .filter(c => c.isActive && c.controlledIndividually !== true)
        .reduce((sum, c) => sum + minorOf(c.creditLimit), 0n);
    const terms = contracts
        .filter(c => c.isActive && c.isMain && c.debtDaysLimit !== null)
        .map(c => c.debtDaysLimit as number);
    return {
        amount: limit > 0n ? formatMinor(limit) : null,
        termDays:
            terms.length && Math.max(...terms) <= INITIAL_TERM_CEILING_DAYS
                ? Math.max(...terms)
                : null,
    };
}
