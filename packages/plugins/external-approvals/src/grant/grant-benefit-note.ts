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
    // Gift and bundle name their products by name, with the quantities.
    gift?: { triggerName: string; triggerQuantity: number; giftName: string; giftQuantity: number };
    bundle?: { percent: number; parts: Array<{ name: string; quantity: number }> };
    ladder?: { metric: string; steps: Array<{ threshold: number; percent: number }> } | null;
}

const MAX_NAMES = 20;

// What the request fields cannot say (price list, products) is said first, in words.
const ladderNote = (benefit: GrantBenefitFacts): string => {
    const { metric, steps } = benefit.ladder as NonNullable<GrantBenefitFacts['ladder']>;
    const amount = metric === 'amount';
    const list = steps
        .map(s => {
            const from = amount
                ? `${kopecksToDecimal(s.threshold)} ${benefit.currencyCode}`
                : `${s.threshold} kg`;
            return `${from} - ${s.percent}%`;
        })
        .join('; ');
    return (
        `СКИДКА ПО ПОРОГАМ в одном заказе, группа ${benefit.productGroup}: ${list}. В заявке процент верхней ступени / ` +
        `THRESHOLD DISCOUNT within one order, group ${benefit.productGroup}; the percent of the request is the top step`
    );
};

export function grantBenefitNote(benefit: GrantBenefitFacts, requestPercent: number): string {
    if (benefit.ladder) return ladderNote(benefit);
    if (benefit.gift) {
        const g = benefit.gift;
        return (
            `ПОДАРОК: при покупке ${g.triggerQuantity} x ${g.triggerName} - ${g.giftQuantity} x ${g.giftName} бесплатно / ` +
            `GIFT: buy ${g.triggerQuantity} x ${g.triggerName}, get ${g.giftQuantity} x ${g.giftName} free`
        );
    }
    if (benefit.bundle) {
        const b = benefit.bundle;
        const set = b.parts.map(p => `${p.name} x ${p.quantity}`).join(' + ');
        return `НАБОР: ${set} вместе - скидка ${b.percent}% / BUNDLE: ${set} together, ${b.percent}% off`;
    }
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
        (requestPercent < 0
            ? `Цена выше прайс-листа ${benefit.priceTypeCode}, процент в заявке отрицательный / ` +
              `The price is above price list ${benefit.priceTypeCode}, so the percent is negative`
            : `Процент в заявке: наибольшая скидка от прайс-листа ${benefit.priceTypeCode} / ` +
              `The percent of the request is the largest discount from price list ${benefit.priceTypeCode}`)
    );
}
