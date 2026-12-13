import { mergeWindows, type DayWindow, type Membership } from './membership-days';
import type { FactTable } from './sales-plan-fact-calc';

const UUID_LENGTH = 36;

// A fact read counts one counterparty while it is linked to one partner: the unit. A partner line is the sum of its units.
export const unitKey = (partnerUuid: string, counterpartyErpId: string): string =>
    `${partnerUuid}|${counterpartyErpId}`;
export const unitPartner = (unit: string): string => unit.slice(0, UUID_LENGTH);
export const unitErpId = (unit: string): string => unit.slice(UUID_LENGTH + 1);

// A dated link of a counterparty to a partner, clipped to a period; to null is open.
export interface LinkWindow extends DayWindow {
    partnerUuid: string;
    erpId: string;
}

const later = (a: string, b: string): string => (a > b ? a : b);
const earlier = (a: string | null, b: string | null): string | null =>
    a === null ? b : b === null ? a : a < b ? a : b;

// The days both lists share; each list holds disjoint windows.
export function intersectWindows(a: readonly DayWindow[], b: readonly DayWindow[]): DayWindow[] {
    return a.flatMap(x =>
        b.flatMap(y => {
            const from = later(x.from, y.from);
            const to = earlier(x.to, y.to);
            return to === null || from < to ? [{ from, to }] : [];
        }),
    );
}

// The days of every unit: the days its counterparty is linked to the partner, cut to the days the partner holds
// the plan's territory when `held` is given (primary territories); without it the link days alone count.
export function unitMembership(
    links: readonly LinkWindow[],
    held: ReadonlyMap<string, readonly DayWindow[]> | null,
): Membership {
    const byUnit = new Map<string, DayWindow[]>();
    for (const { partnerUuid, erpId, from, to } of links) {
        const key = unitKey(partnerUuid, erpId);
        byUnit.set(key, [...(byUnit.get(key) ?? []), { from, to }]);
    }
    const result = new Map<string, DayWindow[]>();
    for (const [unit, windows] of byUnit) {
        const linked = mergeWindows(windows);
        result.set(
            unit,
            held ? intersectWindows(linked, held.get(unitPartner(unit)) ?? []) : linked,
        );
    }
    return result;
}

// Figures of units added up per partner; a partner no unit answered for has no entry.
export function partnerTable(table: FactTable | null): FactTable | null {
    if (!table) return null;
    const values = new Map<string, number>();
    for (const [unit, value] of table.values) {
        const partner = unitPartner(unit);
        values.set(partner, (values.get(partner) ?? 0) + value);
    }
    return { ...table, values };
}

// The figures of an answer keyed by counterparty ERP id, re-keyed to the units asked for.
export function byUnits(table: FactTable, units: Iterable<string>): FactTable {
    const values = new Map<string, number>();
    for (const unit of units) {
        const value = table.values.get(unitErpId(unit));
        if (value !== undefined) values.set(unit, value);
    }
    return { ...table, values };
}
