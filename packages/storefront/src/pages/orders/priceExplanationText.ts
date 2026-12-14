import type { LinePriceExplanation } from './usePriceExplanation';

export interface ExplanationText {
    key: string;
    params: Record<string, string | number>;
}

const KINDS = ['list', 'personal', 'marketing', 'volume', 'promo'];

// The portal words the sentence from the code; the server sends none.
export function explanationText(
    e: LinePriceExplanation,
    untitled: (number: string) => string,
): ExplanationText {
    const kind = KINDS.includes(e.sourceKind) ? e.sourceKind : 'list';
    const name = e.sourceTitle || (e.sourceNumber ? untitled(e.sourceNumber) : '');
    if (kind === 'personal' && name && e.benefitType === 'fixed-price') {
        return { key: 'orders.explain.personal.fixed', params: { name } };
    }
    const percent = e.percent && e.percent > 0 ? Number(e.percent.toFixed(2)) : null;
    if (kind === 'list' || percent === null) {
        return { key: `orders.explain.${kind}.plain`, params: {} };
    }
    if (kind === 'personal' && name)
        return { key: 'orders.explain.personal.named', params: { percent, name } };
    return { key: `orders.explain.${kind}.percent`, params: { percent } };
}
