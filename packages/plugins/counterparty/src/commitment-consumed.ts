import { sumDecimals } from './contract-commitment';
import type { ConsumptionFigure } from './contract-consumption.port';

export interface LeftOutAmount {
    currency: string;
    amount: string;
}

// What a weight commitment could not count: it is shown to the user, never dropped silently.
export interface LeftOut {
    // Sales rows of goods without a unit weight, and their money.
    lines: number;
    amounts: LeftOutAmount[];
    // Sales documents not yet received from the ERP, so their contract is unknown.
    unknownDocuments: number;
}

export function leftOutOf(figures: readonly ConsumptionFigure[]): LeftOut | null {
    const parts = figures.flatMap(f => (f.leftOut ? [f.leftOut] : []));
    const lines = parts.reduce((sum, p) => sum + p.lines, 0);
    const unknownDocuments = parts.reduce((sum, p) => sum + p.unknownDocuments, 0);
    if (lines === 0 && unknownDocuments === 0) return null;
    const byCurrency = new Map<string, string[]>();
    for (const { currency, amount } of parts.flatMap(p => p.amounts))
        byCurrency.set(currency, [...(byCurrency.get(currency) ?? []), amount]);
    return {
        lines,
        unknownDocuments,
        amounts: [...byCurrency].map(([currency, list]) => ({
            currency,
            amount: sumDecimals(list),
        })),
    };
}

// Money of other currencies is never added to the commitment currency; weight ignores currency.
export function consumedOf(
    kind: string,
    currency: string | null,
    figures: readonly ConsumptionFigure[],
): string {
    if (kind === 'weight') return sumDecimals(figures.map(f => f.weightKg ?? '0'));
    if (kind === 'amount')
        return sumDecimals(figures.filter(f => f.currency === currency).map(f => f.amount));
    return sumDecimals(figures.map(f => f.quantity));
}
