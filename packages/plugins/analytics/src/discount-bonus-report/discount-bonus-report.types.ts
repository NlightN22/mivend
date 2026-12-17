import type { RequestContext } from '@vendure/core';

export type DiscountBonusDimension = 'BRAND' | 'COUNTERPARTY' | 'PARTNER';
export type DiscountBonusState = 'OK' | 'NOT_CONFIGURED' | 'TOO_LARGE' | 'UNAVAILABLE';
// NOT_CONFIGURED: the analytics service returned no discount fields, so the discount figures do not exist (never zero).
export type DiscountsState = 'OK' | 'NOT_CONFIGURED' | 'UNAVAILABLE';

export interface DiscountBonusFigures {
    revenueNet: string;
    retroBonus: string;
    discount: string | null;
    // Percents with two fraction digits, null when the base is not above zero: the discount share is of the list revenue
    // (net revenue plus discount, as Analytics discount_percent), the retro bonus share is of the net revenue.
    discountShare: string | null;
    retroBonusShare: string | null;
}

export interface DiscountBonusRow extends DiscountBonusFigures {
    dimensionId: string;
    label: string;
    // PARTNER breakdown only: counterparties with no partner the viewer may see; id and label are empty.
    withoutPartner: boolean;
}

export interface DiscountBonusResult {
    state: DiscountBonusState;
    discountsState: DiscountsState;
    rows: DiscountBonusRow[];
    total: DiscountBonusFigures | null;
    limitedToVisibleCustomers: boolean;
    // Rows of a currency other than the management one carry no retro bonus and are left out, never mixed in.
    otherCurrencyRows: number;
    // Sales lines whose discount could not be derived; they are not in the discount figures.
    discountLinesUnknown: number;
    // The 3 s budget of the read ran out; the figures are not partial.
    timedOut: boolean;
}

export interface ReportPartner {
    id: string;
    name: string;
}

// Registered by the partners plugin; every answer is already cut to the partners the viewer may see.
export interface ReportPartnerSource {
    membersOf(ctx: RequestContext, partnerIds: readonly string[]): Promise<string[]>;
    partnersOf(
        ctx: RequestContext,
        counterpartyErpIds: readonly string[],
    ): Promise<Map<string, ReportPartner>>;
}
