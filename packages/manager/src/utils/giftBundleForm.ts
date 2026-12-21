export const MAX_BUNDLE_PARTS = 10;
const MAX_QUANTITY = 1_000_000;

export interface GiftForm {
    triggerProductId: string;
    triggerQuantity: string;
    giftProductId: string;
    giftQuantity: string;
}

export interface BundlePartForm {
    productId: string;
    quantity: string;
}

export interface BundleForm {
    percent: string;
    parts: BundlePartForm[];
}

export interface QuantityForm {
    gift: GiftForm;
    bundle: BundleForm;
}

export const emptyGift = (): GiftForm => ({
    triggerProductId: '',
    triggerQuantity: '',
    giftProductId: '',
    giftQuantity: '',
});

export const emptyBundle = (): BundleForm => ({
    percent: '',
    parts: [
        { productId: '', quantity: '' },
        { productId: '', quantity: '' },
    ],
});

const whole = (text: string, max: number): number | null =>
    /^\d{1,7}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= max ? Number(text) : null;

export const giftValid = (g: GiftForm): boolean =>
    !!g.triggerProductId &&
    !!g.giftProductId &&
    whole(g.triggerQuantity, MAX_QUANTITY) !== null &&
    whole(g.giftQuantity, MAX_QUANTITY) !== null;

export function bundleValid(b: BundleForm): boolean {
    const ids = b.parts.map(p => p.productId);
    return (
        whole(b.percent, 100) !== null &&
        b.parts.length >= 2 &&
        b.parts.length <= MAX_BUNDLE_PARTS &&
        ids.every(Boolean) &&
        new Set(ids).size === ids.length &&
        b.parts.every(p => whole(p.quantity, MAX_QUANTITY) !== null)
    );
}

export const giftToValue = (g: GiftForm) => ({
    triggerProductId: g.triggerProductId,
    triggerQuantity: Number(g.triggerQuantity),
    giftProductId: g.giftProductId,
    giftQuantity: Number(g.giftQuantity),
});

export const bundleToValue = (b: BundleForm) => ({
    percent: Number(b.percent),
    parts: b.parts.map(p => ({ productId: p.productId, quantity: Number(p.quantity) })),
});

export const quantityDefaults = (): QuantityForm => ({ gift: emptyGift(), bundle: emptyBundle() });
