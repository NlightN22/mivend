import { LIVE_TERM_STATUSES } from '../utils/partnerTermsLinks';
import { adminApi } from './client';
import {
    DiscountRegistryPageDocument,
    MarketingActivityPageDocument,
    type DiscountRegistryItemFieldsFragment,
    type MarketingActivityFieldsFragment,
} from './generated/graphql';
import { fetchPartnerCounterparties } from './partners';

export const PARTNER_TERMS_TAKE = 100;
const LIVE_MARKETING = ['active', 'expiring-soon', 'pending'];

export interface PartnerCounterpartyScope {
    ids: string[];
    names: string[];
    partial: boolean;
}

export interface PartnerTermsData {
    scope: PartnerCounterpartyScope;
    terms: DiscountRegistryItemFieldsFragment[];
    termsTotal: number;
    activities: MarketingActivityFieldsFragment[];
    activitiesPartial: boolean;
}

export async function fetchPartnerScope(partnerId: string): Promise<PartnerCounterpartyScope> {
    const page = await fetchPartnerCounterparties(partnerId, PARTNER_TERMS_TAKE, 0);
    return {
        ids: page.items.map(i => i.counterpartyId),
        names: page.items.map(i => i.name),
        partial: page.totalItems > page.items.length,
    };
}

// The registries have no partner filter yet, so the partner is its counterparties: by name for the registry, by id for the activities.
export async function fetchPartnerTerms(partnerId: string): Promise<PartnerTermsData> {
    const scope = await fetchPartnerScope(partnerId);
    if (!scope.ids.length) {
        return { scope, terms: [], termsTotal: 0, activities: [], activitiesPartial: false };
    }
    const [registry, marketing] = await Promise.all([
        adminApi(DiscountRegistryPageDocument, {
            options: {
                take: PARTNER_TERMS_TAKE,
                filter: {
                    customer: { in: scope.names },
                    status: { in: LIVE_TERM_STATUSES },
                },
                sort: { validTo: 'ASC' },
            },
        }),
        // bounded: one page of live activities, matched to the partner here
        adminApi(MarketingActivityPageDocument, {
            options: {
                take: PARTNER_TERMS_TAKE,
                filter: { status: { in: LIVE_MARKETING } },
                sort: { periodTo: 'ASC' },
            },
        }),
    ]);
    const own = new Set(scope.ids);
    const page = marketing.marketingActivityPage;
    return {
        scope,
        terms: registry.discountRegistryPage.items,
        termsTotal: registry.discountRegistryPage.totalItems,
        activities: page.items.filter(a => (a.counterpartyIds ?? []).some(id => own.has(id))),
        activitiesPartial: page.totalItems > page.items.length,
    };
}
