import { adminApi } from './client';
import { PartnerPriceTypeCardDocument, SetPartnerPriceTypeDocument } from './generated/graphql';

export interface PartnerPriceTypeCard {
    current: { id: string; name: string } | null;
    options: Array<{ value: string; label: string }>;
}

export const PRICE_TYPE_ERRORS: Record<string, string> = {
    PARTNER_REASON_REQUIRED: 'partners.priceType.errors.reasonRequired',
    PARTNER_PRICE_TYPE_UNKNOWN: 'partners.priceType.errors.unknown',
    PARTNER_PRICE_TYPE_UNCHANGED: 'partners.priceType.errors.unchanged',
};

// Only active customer-visible selling types are offered; the server refuses anything else.
export async function fetchPartnerPriceType(partnerId: string): Promise<PartnerPriceTypeCard> {
    const data = await adminApi(PartnerPriceTypeCardDocument, { id: partnerId });
    const types = data.priceTypes.filter(p => p.isActive && p.visibility === 'customer');
    const id = data.partner?.priceTypeId ?? null;
    const named = data.priceTypes.find(p => p.id === id);
    return {
        current: id ? { id, name: named?.name ?? id } : null,
        options: types.map(p => ({ value: p.id, label: p.name })),
    };
}

export async function setPartnerPriceType(
    partnerId: string,
    priceTypeId: string | null,
    reason: string,
): Promise<void> {
    await adminApi(SetPartnerPriceTypeDocument, { partnerId, priceTypeId, reason });
}
