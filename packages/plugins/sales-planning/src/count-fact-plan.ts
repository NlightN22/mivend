import { MAX_UNIT_IDS, type ActiveUnitCountRow } from '@mivend/plugin-analytics';

export interface CountMonth {
    month: string;
    fact: number | null;
    // The customers the node held on the day counted: the last day of the month, today for a running one.
    base: number | null;
    unavailableReason: string | null;
}

// A partner that counted on a day and the counterparties linked to it that day.
export interface PartnerSet {
    partner: string;
    ids: string[];
}

export const flatIds = (sets: readonly PartnerSet[]): string[] => [
    ...new Set(sets.flatMap(set => set.ids)),
];

// Months with the same partners and counterparties share the sets of the call (one set per partner).
export interface SetRun {
    setId: string;
    sets: PartnerSet[];
    // The counterparties of all sets, each once: what the call is packed by.
    members: string[];
    months: string[];
}

export const lastDayOf = (month: string): string => {
    const [year, mon] = month.split('-').map(Number);
    return new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
};

// The day a month is counted on: its last day, or today while it is running.
export const countedDay = (month: string, today: string): string =>
    lastDayOf(month) < today ? lastDayOf(month) : today;

export function runsOf(members: ReadonlyMap<string, PartnerSet[]>): SetRun[] {
    const byKey = new Map<string, SetRun>();
    for (const [month, sets] of members) {
        const sent = sets.filter(set => set.ids.length > 0);
        if (sent.length === 0) continue;
        const key = JSON.stringify(sent);
        const run = byKey.get(key) ?? {
            setId: `r${byKey.size}`,
            sets: sent,
            members: flatIds(sent),
            months: [],
        };
        run.months.push(month);
        byKey.set(key, run);
    }
    return [...byKey.values()];
}

// The set of one partner inside a run.
export const partnerSetId = (run: SetRun, index: number): string => `${run.setId}.${index}`;

// Runs packed in order into calls of at most the id budget of one call; a run above it alone is `tooLarge`.
export function packRuns(runs: readonly SetRun[]): { calls: SetRun[][]; tooLarge: SetRun[] } {
    const calls: SetRun[][] = [];
    const tooLarge: SetRun[] = [];
    let used = 0;
    for (const run of runs) {
        if (run.members.length > MAX_UNIT_IDS) {
            tooLarge.push(run);
            continue;
        }
        if (calls.length === 0 || used + run.members.length > MAX_UNIT_IDS) {
            calls.push([]);
            used = 0;
        }
        calls[calls.length - 1].push(run);
        used += run.members.length;
    }
    return { calls, tooLarge };
}

// The month a bucket start belongs to; half a day on makes a local midnight and a UTC one the same month.
export const monthOfBucket = (periodStart: Date): string =>
    new Date(periodStart.getTime() + 12 * 3_600_000).toISOString().slice(0, 7);

// The threshold is stored in minor units; the call takes a decimal string, empty meaning any positive net shipment.
export const thresholdText = (minor: number | null): string =>
    minor === null ? '' : `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, '0')}`;

export const rowsOfMonth = (
    rows: readonly ActiveUnitCountRow[],
    setId: string,
    month: string,
): ActiveUnitCountRow[] =>
    rows.filter(r => r.setId === setId && r.periodStart && monthOfBucket(r.periodStart) === month);

// Partners with an active counterparty in the month.
export const activePartners = (
    rows: readonly ActiveUnitCountRow[],
    run: SetRun,
    month: string,
): number =>
    run.sets.filter((_, index) =>
        rowsOfMonth(rows, partnerSetId(run, index), month).some(row => row.activeUnits > 0),
    ).length;

// A partner is active when any of its counterparties is: the rows of its set and month, one synthetic row per value.
export function activePartnerRows(
    rows: readonly ActiveUnitCountRow[],
    run: SetRun,
    month: string,
): ActiveUnitCountRow[] {
    return run.sets.flatMap((_, index) =>
        rowsOfMonth(rows, partnerSetId(run, index), month)
            .filter(row => row.activeUnits > 0)
            .map(row => ({ ...row, activeUnits: 1 })),
    );
}
