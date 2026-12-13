import type { MovedPair } from '@mivend/plugin-territories';

import type { RangeRow } from './territory-range-split';

export const SUGGESTION_MONTHS = 3;

const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

// The last whole days before `today`: from three months back to yesterday, both ends inclusive.
export function lastMonthsWindow(today: string, months: number): { from: string; to: string } {
    const [y, m, d] = today.split('-').map(Number);
    const from = new Date(Date.UTC(y, m - 1 - months, d));
    if (from.getUTCDate() !== d) from.setUTCDate(0);
    return { from: isoDay(from), to: isoDay(new Date(Date.UTC(y, m - 1, d - 1))) };
}

// The moved products of each unit (a counterparty of a partner line) as open-ended ranges; the fact segment cuts them to the window.
export const openRows = (
    pairs: readonly MovedPair[],
    unitsByCounterparty: ReadonlyMap<string, readonly string[]>,
): RangeRow[] =>
    pairs.flatMap(pair =>
        (unitsByCounterparty.get(pair.customerErpId) ?? []).map(unit => ({
            unit,
            productErpId: pair.productErpId,
            validFrom: '1900-01-01',
            validTo: null,
        })),
    );

// The amount less the moved range's share of the partner's fact; null when there is nothing to base a share on.
export function suggestedAmount(amount: number, moved: number, rest: number): number | null {
    const total = moved + rest;
    if (moved <= 0 || rest < 0 || total <= 0) return null;
    return Math.max(0, Math.round(amount * (rest / total)));
}
