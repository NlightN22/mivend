import { formatMoney } from '../../i18n/format';
import { tr } from '../../utils/lazyLabels';

export const BENEFIT_TYPES = [
    'additional-discount',
    'final-discount',
    'fixed-price',
    'markup',
] as const;
export type BenefitType = (typeof BENEFIT_TYPES)[number];

export interface BenefitValue {
    benefitType: string;
    percent: number | null;
    fixedPrice?: number | null;
    currencyCode?: string | null;
}

export const benefitKey = (type: string): string =>
    type.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

export const benefitTypeLabel = (type: string): string =>
    tr(`specialTerms.benefit.${benefitKey(type)}`);

// What the terms give, in one line: the price of a fixed price, the percent otherwise.
export function benefitText(value: BenefitValue): string {
    if (value.benefitType === 'fixed-price') {
        return value.fixedPrice != null && value.currencyCode
            ? formatMoney(value.fixedPrice, value.currencyCode)
            : '—';
    }
    // A markup is stored as a negative percent; the label already says which way it goes.
    return value.percent === null ? '—' : `${Math.abs(value.percent)}%`;
}

const AMOUNT = /^(\d{1,8})(?:[.,](\d{1,2}))?$/;

// Decimal text to minor units without floating point; null when it is not an amount above zero.
export function toMinorUnits(text: string): number | null {
    const match = AMOUNT.exec(text.trim());
    if (!match) return null;
    const minor = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    return minor > 0 && minor <= 2_147_483_647 ? minor : null;
}

export function fromMinorUnits(minor: number): string {
    const text = String(minor).padStart(3, '0');
    return `${text.slice(0, -2)}.${text.slice(-2)}`;
}
