import {
    ENDED_TERM_STATUSES,
    LIVE_MARKETING_STATUSES,
    LIVE_TERM_STATUSES,
} from '../utils/partnerTermsLinks';
import { adminApi } from './client';
import {
    DiscountRegistryPageDocument,
    MarketingActivityPageDocument,
    type DiscountRegistryItemFieldsFragment,
    type MarketingActivityFieldsFragment,
} from './generated/graphql';

export const PARTNER_TERMS_TAKE = 10;

export interface PartnerTermsData {
    terms: DiscountRegistryItemFieldsFragment[];
    termsTotal: number;
    activities: MarketingActivityFieldsFragment[];
    activitiesTotal: number;
}

export async function fetchPartnerTerms(partnerId: string): Promise<PartnerTermsData> {
    const [registry, marketing] = await Promise.all([
        adminApi(DiscountRegistryPageDocument, {
            options: {
                take: PARTNER_TERMS_TAKE,
                filter: { partner: { in: [partnerId] }, status: { in: LIVE_TERM_STATUSES } },
                sort: { validTo: 'ASC' },
            },
        }),
        adminApi(MarketingActivityPageDocument, {
            options: {
                take: PARTNER_TERMS_TAKE,
                filter: { partner: { in: [partnerId] }, status: { in: LIVE_MARKETING_STATUSES } },
                sort: { periodTo: 'ASC' },
            },
        }),
    ]);
    return {
        terms: registry.discountRegistryPage.items,
        termsTotal: registry.discountRegistryPage.totalItems,
        activities: marketing.marketingActivityPage.items,
        activitiesTotal: marketing.marketingActivityPage.totalItems,
    };
}

export async function fetchPartnerTermsHistory(
    partnerId: string,
): Promise<{ terms: DiscountRegistryItemFieldsFragment[]; total: number }> {
    const { discountRegistryPage } = await adminApi(DiscountRegistryPageDocument, {
        options: {
            take: PARTNER_TERMS_TAKE,
            filter: { partner: { in: [partnerId] }, status: { in: ENDED_TERM_STATUSES } },
            sort: { validTo: 'DESC' },
        },
    });
    return { terms: discountRegistryPage.items, total: discountRegistryPage.totalItems };
}
