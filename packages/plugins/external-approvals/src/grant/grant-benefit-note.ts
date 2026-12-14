import { kopecksToDecimal } from '../credit-request-body';

export interface GrantBenefitFacts {
    type: string;
    priceTypeCode: string;
    percent: number;
    fixedPrice?: number | null;
    currencyCode?: string | null;
    // Names of the chosen products; empty when the terms cover a product group.
    productNames: string[];
    productGroup: string | null;
}

const MAX_NAMES = 20;

// The approvals contract knows a discount percent only, so what the terms really give is said first, in words.
export function grantBenefitNote(benefit: GrantBenefitFacts): string {
    if (benefit.type === 'final-discount') {
        return (
            `ИТОГОВАЯ скидка ${benefit.percent}% от прайс-листа ${benefit.priceTypeCode} (не дополнительная скидка) / ` +
            `FINAL discount ${benefit.percent}% from price list ${benefit.priceTypeCode} (not an additional discount)`
        );
    }
    if (benefit.type !== 'fixed-price') return '';
    const price = `${kopecksToDecimal(benefit.fixedPrice as number)} ${benefit.currencyCode}`;
    const shown = benefit.productNames.slice(0, MAX_NAMES);
    const rest = benefit.productNames.length - shown.length;
    const scope = shown.length
        ? `${shown.join(', ')}${rest > 0 ? ` (+${rest})` : ''}`
        : (benefit.productGroup ?? '');
    return (
        `ФИКСИРОВАННАЯ ЦЕНА ${price} за единицу / FIXED PRICE ${price} per unit: ${scope}. ` +
        `Процент в заявке: наибольшая скидка от прайс-листа ${benefit.priceTypeCode} / ` +
        `The percent of the request is the largest discount from price list ${benefit.priceTypeCode}`
    );
}
