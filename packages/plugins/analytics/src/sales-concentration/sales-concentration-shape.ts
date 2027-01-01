import type {
    AbcClass,
    ConcentrationClassTotal,
    SalesConcentrationResult,
} from './sales-concentration.types';

export interface ConcentrationRankedRow {
    rank: number;
    counterpartyId: string | null;
    name: string | null;
    amount: string;
    share: string;
    cumulativeShare: string;
    abcClass: AbcClass;
}

export interface ConcentrationCurrency {
    currency: string;
    rows: ConcentrationRankedRow[];
    classes: Array<Omit<ConcentrationClassTotal, 'currency'>>;
    totalAmount: string;
    rankedCount: number;
    notPositiveCount: number;
    // The ranking has more rows than returned: the list is a top, never the whole.
    cut: boolean;
}

// One ranking per wire currency; the shares of the service are never recomputed or summed across currencies.
export function shapeCurrencies(
    result: SalesConcentrationResult,
    names: ReadonlyMap<string, { id: string; name: string }>,
    toCode: (wire: string) => string,
): ConcentrationCurrency[] {
    return result.totals.map(total => {
        const rows = result.rows
            .filter(r => r.currency === total.currency)
            .map(r => ({
                rank: r.rank,
                counterpartyId: names.get(r.dimensionId)?.id ?? null,
                name: names.get(r.dimensionId)?.name ?? null,
                amount: r.amount,
                share: r.share,
                cumulativeShare: r.cumulativeShare,
                abcClass: r.abcClass,
            }));
        return {
            currency: toCode(total.currency),
            rows,
            classes: result.classes
                .filter(c => c.currency === total.currency)
                .map(c => ({
                    abcClass: c.abcClass,
                    count: c.count,
                    amount: c.amount,
                    share: c.share,
                })),
            totalAmount: total.amount,
            rankedCount: total.rankedCount,
            notPositiveCount: total.notPositiveCount,
            cut: total.rankedCount > rows.length,
        };
    });
}
