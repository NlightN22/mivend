import type { FactTable } from './sales-plan-fact-calc';
import { localDayStart } from './sales-plan-period';
import { dayAfter, type SplitSlice } from './territory-range-split';

// The days a customer was a member of the plan's territory: [from, to), to null is open.
export interface DayWindow {
    from: string;
    to: string | null;
}

export type Membership = ReadonlyMap<string, readonly DayWindow[]>;

// Both ends are dates, the end inclusive.
export interface Segment {
    from: string;
    to: string;
}

const dayBefore = (day: string): string => {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};

// Records that touch or overlap are one stretch of days, so leaving and returning on one day splits nothing.
export function mergeWindows(rows: ReadonlyArray<DayWindow>): DayWindow[] {
    const out: DayWindow[] = [];
    for (const row of [...rows].sort((a, b) => a.from.localeCompare(b.from))) {
        const last = out[out.length - 1];
        if (last && (last.to === null || row.from <= last.to)) {
            if (last.to !== null && (row.to === null || row.to > last.to)) last.to = row.to;
        } else out.push({ from: row.from, to: row.to });
    }
    return out;
}

// The member days inside the segment, as [from, to) with both ends set.
function inside(
    windows: readonly DayWindow[],
    segment: Segment,
): Array<{ from: string; to: string }> {
    const end = dayAfter(segment.to);
    return windows.flatMap(w => {
        const from = w.from > segment.from ? w.from : segment.from;
        const to = w.to !== null && w.to < end ? w.to : end;
        return from < to ? [{ from, to }] : [];
    });
}

// A membership record of the channel's primary territories; `own` marks those of the plan's territory.
export interface ChannelRecord extends DayWindow {
    own: boolean;
}

// Own member days, each start moved back over the days since the period start on which no record held the customer.
export function claimedDays(records: readonly ChannelRecord[], periodStart: string): DayWindow[] {
    const claimed = records.flatMap(({ own, from, to }) => {
        if (!own) return [];
        const since = records
            .filter(r => r.from < from)
            .reduce((day, r) => {
                const end = r.to === null || r.to > from ? from : r.to;
                return end > day ? end : day;
            }, periodStart);
        return [{ from: since < from ? since : from, to }];
    });
    return mergeWindows(claimed);
}

const whole = (days: ReadonlyArray<{ from: string; to: string }>, segment: Segment): boolean =>
    days.length === 1 && days[0].from === segment.from && days[0].to === dayAfter(segment.to);

export function coversAll(
    membership: Membership,
    customers: readonly string[],
    segment: Segment,
): boolean {
    return customers.every(c => whole(inside(membership.get(c) ?? [], segment), segment));
}

// One read of the plain (not over lines) customer figures; `customers` null takes every row of the answer.
export interface WindowRead extends Segment {
    customers: ReadonlySet<string> | null;
}

// Customers with the same member days share a read; days without a member are not asked at all.
export function windowReads(
    membership: Membership | null | undefined,
    customers: readonly string[],
    segment: Segment,
): WindowRead[] {
    if (!membership || coversAll(membership, customers, segment)) {
        return [{ from: segment.from, to: segment.to, customers: null }];
    }
    const groups = new Map<string, WindowRead & { customers: Set<string> }>();
    for (const customer of customers) {
        for (const days of inside(membership.get(customer) ?? [], segment)) {
            const key = `${days.from}|${days.to}`;
            const group = groups.get(key) ?? {
                from: days.from,
                to: dayBefore(days.to),
                customers: new Set<string>(),
            };
            group.customers.add(customer);
            groups.set(key, group);
        }
    }
    return [...groups.values()].sort(
        (a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
    );
}

export function onlyCustomers(table: FactTable, customers: ReadonlySet<string> | null): FactTable {
    if (!customers) return table;
    return { ...table, values: new Map([...table.values].filter(([id]) => customers.has(id))) };
}

// Every slice of a customer, the subtracted range parts included, is cut to the same member days.
export function withMembership(
    slices: readonly SplitSlice[],
    membership: Membership,
    segment: Segment,
    timeZone: string,
): SplitSlice[] {
    return slices.flatMap(entry => {
        const days = inside(membership.get(entry.customer) ?? [], segment);
        if (whole(days, segment)) return [entry];
        return days.flatMap((window, index) => {
            const start = localDayStart(window.from, timeZone);
            const end = localDayStart(window.to, timeZone);
            const { slice } = entry;
            const validFrom = slice.validFrom && slice.validFrom > start ? slice.validFrom : start;
            const validTo = slice.validTo && slice.validTo < end ? slice.validTo : end;
            if (validFrom >= validTo) return [];
            const sliceId = `${slice.sliceId}.m${index}`;
            return [{ ...entry, slice: { ...slice, sliceId, validFrom, validTo } }];
        });
    });
}
