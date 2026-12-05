import type { FrozenRangeRow, RangeRow } from './territory-range-split';

// Days as YYYY-MM-DD; `to` is exclusive.
export interface DayInterval {
    from: string;
    to: string;
}

// One period of one product as the rules of a product territory give it today.
export interface EvaluatedRow extends DayInterval {
    productErpId: string;
}

export function mergeDays(intervals: readonly DayInterval[]): DayInterval[] {
    const sorted = [...intervals].sort((a, b) => a.from.localeCompare(b.from));
    const out: DayInterval[] = [];
    for (const { from, to } of sorted) {
        const last = out[out.length - 1];
        if (last && from <= last.to) last.to = to > last.to ? to : last.to;
        else out.push({ from, to });
    }
    return out;
}

const within = (intervals: readonly DayInterval[], days: readonly DayInterval[]): DayInterval[] =>
    intervals.flatMap(a =>
        days.flatMap(b => {
            const from = a.from > b.from ? a.from : b.from;
            const to = a.to < b.to ? a.to : b.to;
            return from < to ? [{ from, to }] : [];
        }),
    );

const byProduct = (rows: readonly EvaluatedRow[]): Map<string, DayInterval[]> => {
    const out = new Map<string, DayInterval[]>();
    for (const row of rows) {
        const mine = out.get(row.productErpId);
        if (mine) mine.push(row);
        else out.set(row.productErpId, [row]);
    }
    return out;
};

const signature = (products: Iterable<[string, DayInterval[]]>): string =>
    [...products]
        .flatMap(([id, days]) =>
            days.length === 0
                ? []
                : [
                      `${id}:${mergeDays(days)
                          .map(d => `${d.from}/${d.to}`)
                          .join()}`,
                  ],
        )
        .sort()
        .join(';');

export function clipRows(rows: readonly FrozenRangeRow[], days: DayInterval): FrozenRangeRow[] {
    return rows.flatMap(row => {
        const from = row.validFrom > days.from ? row.validFrom : days.from;
        const to = row.validTo !== null && row.validTo < days.to ? row.validTo : days.to;
        return from < to ? [{ ...row, validFrom: from, validTo: to }] : [];
    });
}

// The customers whose saved range of one product territory equals the evaluated one on every day that has a saved
// product, with those days. Rows are already clipped to the segment.
export function matchingCustomers(
    saved: readonly RangeRow[],
    evaluated: readonly EvaluatedRow[],
): Map<string, DayInterval[]> {
    const perCustomer = new Map<string, EvaluatedRow[]>();
    for (const row of saved) {
        const entry = {
            productErpId: row.productErpId,
            from: row.validFrom,
            to: row.validTo as string,
        };
        const mine = perCustomer.get(row.customerErpId);
        if (mine) mine.push(entry);
        else perCustomer.set(row.customerErpId, [entry]);
    }
    const products = [...byProduct(evaluated)];
    // Customers of one territory mostly share their days, so the expected range is built once per set of days.
    const expected = new Map<string, string>();
    const out = new Map<string, DayInterval[]>();
    for (const [customer, rows] of perCustomer) {
        const days = mergeDays(rows);
        const key = JSON.stringify(days);
        let wanted = expected.get(key);
        if (wanted === undefined) {
            wanted = signature(products.map(([id, own]) => [id, within(own, days)]));
            expected.set(key, wanted);
        }
        if (signature(byProduct(rows)) === wanted) out.set(customer, days);
    }
    return out;
}
