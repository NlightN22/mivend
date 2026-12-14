import type { PriceDecisionTrace } from './price-decision-trace.entity';
import type { LineTrace } from './price-trace';

export type PriceSourceKind = 'list' | 'personal' | 'marketing' | 'volume' | 'promo';

export interface PublishedSource {
    number: string;
    title: string | null;
    benefitType?: string | null;
}

export interface PriceExplanation {
    sourceKind: PriceSourceKind;
    sourceNumber: string | null;
    sourceTitle: string | null;
    percent: number | null;
    benefitType: string | null;
    referencePrice: number;
    price: number;
}

export type WinnerRow = Pick<
    PriceDecisionTrace,
    'kind' | 'ruleId' | 'percent' | 'basePrice' | 'storedUnitPrice'
>;

const KIND: Record<string, PriceSourceKind> = {
    none: 'list',
    ladder: 'volume',
    grant: 'personal',
    setup: 'personal',
    manual: 'personal',
    promo: 'promo',
};

export const sourceKindOf = (kind: string): PriceSourceKind => KIND[kind] ?? 'list';

// Only the winner leaves: no candidates, floor or cost; a special term is named only when it is shown to the customer.
export function explainWinner(row: WinnerRow, source: PublishedSource | null): PriceExplanation {
    // A markup is never explained to the customer: the price reads as their own list price.
    if ((row.percent ?? 0) < 0) return explainWinner(listRow(row), null);
    const sourceKind = sourceKindOf(row.kind);
    const named = sourceKind === 'personal' && source;
    return {
        sourceKind,
        sourceNumber: named ? source.number : null,
        sourceTitle: named ? source.title : null,
        percent: row.percent,
        benefitType: named ? (source.benefitType ?? null) : null,
        referencePrice: row.basePrice,
        price: row.storedUnitPrice,
    };
}

const listRow = (row: WinnerRow): WinnerRow => ({
    kind: 'none',
    ruleId: null,
    percent: null,
    basePrice: row.storedUnitPrice,
    storedUnitPrice: row.storedUnitPrice,
});

export function winnerRowOf(trace: LineTrace): WinnerRow {
    return {
        kind: trace.winner?.kind ?? 'none',
        ruleId: trace.winner?.ruleId ?? null,
        percent: trace.percent,
        basePrice: trace.basePrice,
        storedUnitPrice: trace.customerPrice,
    };
}
