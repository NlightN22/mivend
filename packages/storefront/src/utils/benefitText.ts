import type { ExplanationText } from '../pages/orders/priceExplanationText';

export interface BenefitView {
    sourceKind: string;
    sourceNumber?: string | null;
    sourceTitle?: string | null;
    percent: number;
}

const KINDS = ['personal', 'marketing', 'volume', 'promo'];

export function roundedPercent(percent: number): number {
    return Number(percent.toFixed(2));
}

export function benefitText(
    benefit: BenefitView,
    untitled: (number: string) => string,
): ExplanationText {
    const kind = KINDS.includes(benefit.sourceKind) ? benefit.sourceKind : 'personal';
    const percent = roundedPercent(benefit.percent);
    const name =
        benefit.sourceTitle || (benefit.sourceNumber ? untitled(benefit.sourceNumber) : '');
    if (kind === 'personal' && name) return { key: 'benefits.named', params: { percent, name } };
    return { key: `benefits.${kind}`, params: { percent } };
}
