import { sumDecimals } from '../order-analytics/order-turnover-merge';
import type { SalesTurnoverRow } from '../sales-analytics/sales-metrics.types';

export interface TopSetRow {
    setId: string;
    rank: number;
    // Net sales of the whole window.
    amount: string;
    // One decimal string per month of the window, "0.00" for a month without sales.
    monthly: string[];
}

export interface TopSetsCurrency {
    currency: string;
    // Net sales of every set with a positive total.
    totalAmount: string;
    rankedCount: number;
    rows: TopSetRow[];
}

export interface RankedCurrency {
    total: string;
    ranked: number;
    top: Array<{ setId: string; amount: string }>;
}

const positive = (amount: string): boolean => Number(amount) > 0;

// Totals per currency and set; a set with zero or negative net sales is not ranked.
export function rankByCurrency(
    rows: readonly SalesTurnoverRow[],
    toCode: (value: string) => string,
    top: number,
): Map<string, RankedCurrency> {
    const sums = new Map<string, Map<string, string>>();
    for (const row of rows) {
        const currency = toCode(row.currency);
        const bySet = sums.get(currency) ?? new Map<string, string>();
        bySet.set(
            row.dimensionId,
            sumDecimals(bySet.get(row.dimensionId) ?? '0.00', row.netSales.amount, 2),
        );
        sums.set(currency, bySet);
    }
    const out = new Map<string, RankedCurrency>();
    for (const [currency, bySet] of sums) {
        const ranked = [...bySet.entries()]
            .filter(([, amount]) => positive(amount))
            .sort(([ai, a], [bi, b]) => Number(b) - Number(a) || ai.localeCompare(bi));
        out.set(currency, {
            total: ranked.reduce((sum, [, amount]) => sumDecimals(sum, amount, 2), '0.00'),
            ranked: ranked.length,
            top: ranked.slice(0, top).map(([setId, amount]) => ({ setId, amount })),
        });
    }
    return out;
}

// The monthly figures of the chosen sets, in the order of the ranking; months without documents are zeros.
export function monthlyRows(
    months: readonly string[],
    rows: readonly SalesTurnoverRow[],
    toCode: (value: string) => string,
    currency: string,
    chosen: ReadonlyArray<{ setId: string; amount: string }>,
): TopSetRow[] {
    const byMonth = new Map<string, Map<string, string>>();
    for (const row of rows) {
        if (!row.periodStart || toCode(row.currency) !== currency) continue;
        const month = row.periodStart.toISOString().slice(0, 10);
        const held = byMonth.get(row.dimensionId) ?? new Map<string, string>();
        held.set(month, sumDecimals(held.get(month) ?? '0.00', row.netSales.amount, 2));
        byMonth.set(row.dimensionId, held);
    }
    return chosen.map(({ setId, amount }, index) => ({
        setId,
        rank: index + 1,
        amount,
        monthly: months.map(m => byMonth.get(setId)?.get(m) ?? '0.00'),
    }));
}

// Each set reduced to the counterparties the viewer may see; a set left empty drops out.
export function restrictToVisible(
    sets: ReadonlyArray<{ setId: string; counterpartyErpIds: string[] }>,
    visible: readonly string[] | null,
): { sets: Array<{ setId: string; counterpartyIds: string[] }>; partial: boolean } {
    const allowed = visible === null ? null : new Set(visible);
    let partial = false;
    const kept = sets.flatMap(set => {
        const ids = allowed
            ? set.counterpartyErpIds.filter(id => allowed.has(id))
            : set.counterpartyErpIds;
        if (ids.length < set.counterpartyErpIds.length) partial = true;
        return ids.length ? [{ setId: set.setId, counterpartyIds: ids }] : [];
    });
    return { sets: kept, partial };
}
