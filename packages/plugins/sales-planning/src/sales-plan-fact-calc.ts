import type { PlanLineKind } from './types';

export interface FactAmountRow {
    dimensionId: string;
    currency: string;
    amount: string;
}

export interface FactLine {
    id: number;
    parentLineId: number | null;
    kind: PlanLineKind;
    subjectId: string;
}

// Decimal text of major units to minor units; a malformed figure is no figure.
export function decimalToMinor(value: string): number | null {
    const trimmed = value.trim();
    if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
    const minor = Math.round(Number(trimmed) * 100);
    return Number.isSafeInteger(minor) ? minor : null;
}

// The currency with the largest total; plans are stored in minor units of a single currency.
export function dominantCurrency(rows: readonly FactAmountRow[]): string | null {
    const totals = new Map<string, number>();
    for (const row of rows) {
        const minor = decimalToMinor(row.amount);
        if (minor !== null)
            totals.set(row.currency, (totals.get(row.currency) ?? 0) + Math.abs(minor));
    }
    return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function minorByDimension(rows: readonly FactAmountRow[]): Map<string, number> {
    const dominant = dominantCurrency(rows);
    const result = new Map<string, number>();
    for (const row of rows) {
        if (row.currency !== dominant) continue;
        const minor = decimalToMinor(row.amount);
        if (minor !== null) result.set(row.dimensionId, (result.get(row.dimensionId) ?? 0) + minor);
    }
    return result;
}

// What the analytics service returned; a key it left out means zero only when the answer covered everything.
export interface FactTable {
    values: ReadonlyMap<string, number>;
    complete: boolean;
    // The currency the figures are in (the dominant one of the answer); null when the answer held no figure.
    currency?: string | null;
}

const figure = (table: FactTable | null, id: string): number | null =>
    table === null ? null : (table.values.get(id) ?? (table.complete ? 0 : null));

// Manager and customer lines read their own figure; a department sums its manager lines; a customer is the lowest level.
// territory: the manager line of a territory plan is the sum of its customer lines (the territory members), not the manager's whole turnover.
export function factOfLines(
    lines: readonly FactLine[],
    managers: FactTable | null,
    customers: FactTable | null,
    territory = false,
): Map<number, number | null> {
    const children = new Map<number, FactLine[]>();
    for (const line of lines) {
        if (line.parentLineId === null) continue;
        children.set(line.parentLineId, [...(children.get(line.parentLineId) ?? []), line]);
    }
    const result = new Map<number, number | null>();
    const compute = (line: FactLine): number | null => {
        if (result.has(line.id)) return result.get(line.id) ?? null;
        let value: number | null = null;
        if (line.kind === 'manager' && !territory) value = figure(managers, line.subjectId);
        else if (line.kind === 'customer') value = figure(customers, line.subjectId);
        else if (line.kind === 'manager' || line.kind === 'department' || line.kind === 'head') {
            const below = (children.get(line.id) ?? []).map(compute);
            // A territory manager without members has no turnover of the territory: zero, once customers were asked.
            if (line.kind === 'manager' && below.length === 0) value = customers ? 0 : null;
            else
                value =
                    below.length > 0 && below.every(v => v !== null)
                        ? below.reduce<number>((a, v) => a + (v as number), 0)
                        : null;
        }
        result.set(line.id, value);
        return value;
    };
    for (const line of lines) compute(line);
    return result;
}

// The assignee's turnover outside the territory: the whole figure of the manager minus the members' sum; null when either is unknown.
export function outsideOfLines(
    lines: readonly FactLine[],
    managers: FactTable | null,
    facts: ReadonlyMap<number, number | null>,
): Map<number, number> {
    const result = new Map<number, number>();
    for (const line of lines) {
        if (line.kind !== 'manager') continue;
        const whole = figure(managers, line.subjectId);
        const inside = facts.get(line.id) ?? null;
        if (whole !== null && inside !== null) result.set(line.id, whole - inside);
    }
    return result;
}

// The months of one KPI and level added up: a key is summed over the months, and the answer is complete only when every month was.
export function sumTables(tables: readonly FactTable[]): FactTable {
    const values = new Map<string, number>();
    for (const table of tables) {
        for (const [key, value] of table.values) values.set(key, (values.get(key) ?? 0) + value);
    }
    return {
        values,
        complete: tables.every(table => table.complete),
        currency: tables.find(table => table.currency)?.currency ?? null,
    };
}

// Customers cut by product range take the split figure; the others keep the plain one. A product plan has no plain figure.
export function overlaySplit(
    base: FactTable | null,
    split: FactTable,
    productPlan: boolean,
): FactTable | null {
    if (productPlan) return split;
    if (base === null) return null;
    const values = new Map(base.values);
    for (const [customer, value] of split.values) values.set(customer, value);
    return {
        values,
        complete: base.complete && split.complete,
        currency: base.currency ?? split.currency,
    };
}
