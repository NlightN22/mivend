import { toMinorUnits } from '../components/special-terms/benefit';
import {
    bundleToValue,
    bundleValid,
    emptyBundle,
    emptyGift,
    giftToValue,
    giftValid,
    type BundleForm,
    type GiftForm,
} from './giftBundleForm';

export const MAX_EXTRA_MECHANICS = 4;
export const EXTRA_MECHANIC_TYPES = ['additional-discount', 'gift', 'bundle', 'fixed-price'];

export interface ExtraMechanicForm {
    benefitType: string;
    percent: string;
    facetCode: string;
    facetValueCode: string;
    gift: GiftForm;
    bundle: BundleForm;
    fixedPrice: string;
    productIds: string[];
}

export const emptyExtra = (): ExtraMechanicForm => ({
    benefitType: 'additional-discount',
    percent: '',
    facetCode: '',
    facetValueCode: '',
    gift: emptyGift(),
    bundle: emptyBundle(),
    fixedPrice: '',
    productIds: [],
});

const byProducts = (e: ExtraMechanicForm): boolean =>
    e.benefitType === 'fixed-price' && e.productIds.length > 0;

export function extraValid(e: ExtraMechanicForm): boolean {
    if (e.benefitType === 'gift') return giftValid(e.gift);
    if (e.benefitType === 'bundle') return bundleValid(e.bundle);
    const grouped = !!e.facetCode && !!e.facetValueCode;
    if (e.benefitType === 'fixed-price') {
        return toMinorUnits(e.fixedPrice) !== null && (byProducts(e) || grouped);
    }
    const percent = Number(e.percent);
    return grouped && e.percent.trim() !== '' && percent > 0 && percent <= 100;
}

export function extraInput(e: ExtraMechanicForm): Record<string, unknown> {
    if (e.benefitType === 'gift') return { gift: giftToValue(e.gift) };
    if (e.benefitType === 'bundle') return { bundle: bundleToValue(e.bundle) };
    const group = { facetCode: e.facetCode, facetValueCode: e.facetValueCode };
    if (e.benefitType === 'fixed-price') {
        return byProducts(e)
            ? { fixedPrice: toMinorUnits(e.fixedPrice), productIds: e.productIds }
            : { ...group, fixedPrice: toMinorUnits(e.fixedPrice) };
    }
    return { ...group, percent: Number(e.percent) };
}
