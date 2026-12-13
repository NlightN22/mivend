import type { PriceDecisionTrace } from './price-decision-trace.entity';

export type PriceSourceKind = 'list' | 'personal' | 'marketing' | 'volume' | 'promo';

export interface PublishedSource {
    number: string;
    title: string | null;
}

export interface PriceExplanation {
    sourceKind: PriceSourceKind;
    sourceNumber: string | null;
    sourceTitle: string | null;
    percent: number | null;
    referencePrice: number;
    price: number;
}

type WinnerRow = Pick<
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
    const sourceKind = sourceKindOf(row.kind);
    const named = sourceKind === 'personal' && source;
    return {
        sourceKind,
        sourceNumber: named ? source.number : null,
        sourceTitle: named ? source.title : null,
        percent: row.percent,
        referencePrice: row.basePrice,
        price: row.storedUnitPrice,
    };
}
