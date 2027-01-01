import type { OrderFrequencyRow } from './order-frequency.types';

export interface FrequencyCurrencyFigure {
    currency: string;
    orderCount: number;
    ordersWithoutAmount: number;
    amount: string;
    averageCheck: string | null;
}

export interface FrequencyCustomer {
    counterpartyId: string | null;
    name: string | null;
    orderCount: number;
    // Null when the customer has fewer than two ordering days in the period; never zero.
    medianIntervalDays: string | null;
    intervalCount: number;
    currencies: FrequencyCurrencyFigure[];
}

export interface FrequencyShape {
    customers: FrequencyCustomer[];
    cut: boolean;
}

// Each currency stays its own figure; amounts are never summed across currencies and nothing is recomputed.
export function shapeFrequency(
    rows: OrderFrequencyRow[],
    limit: number,
    names: ReadonlyMap<string, { id: string; name: string }>,
    toCode: (wire: string) => string,
): FrequencyShape {
    const byCustomer = new Map<string, OrderFrequencyRow[]>();
    for (const row of rows)
        byCustomer.set(row.dimensionId, [...(byCustomer.get(row.dimensionId) ?? []), row]);
    const ordered = [...byCustomer.entries()]
        .map(([id, own]) => ({ id, own, orders: own.reduce((sum, r) => sum + r.orderCount, 0) }))
        .sort((a, b) => b.orders - a.orders || a.id.localeCompare(b.id));
    const customers = ordered.slice(0, limit).map(({ id, own, orders }) => ({
        counterpartyId: names.get(id)?.id ?? null,
        name: names.get(id)?.name ?? null,
        orderCount: orders,
        medianIntervalDays: own[0].medianIntervalDays,
        intervalCount: own[0].intervalCount,
        currencies: own.map(r => ({
            currency: toCode(r.currency),
            orderCount: r.orderCount,
            ordersWithoutAmount: r.ordersWithoutAmount,
            amount: r.amount,
            averageCheck: r.averageCheck,
        })),
    }));
    return { customers, cut: ordered.length > limit };
}
