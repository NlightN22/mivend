import { groupTokenId } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { adminApi } from './client';
import { DiscountBonusReportDocument } from './generated/graphql';
import type { OrderAnalyticsFilterKind, OrderAnalyticsGroupKind } from './generated/graphql';
import type { OrderAnalyticsEntityFilter, OrderAnalyticsState } from './orderAnalytics';
import type { OrderAnalyticsGroupFilter } from './analyticsGroups';
import { periodInstants } from './orderAnalyticsPeriod';

export type DiscountBonusDimension = 'BRAND' | 'COUNTERPARTY' | 'PARTNER';
export type DiscountsState = 'OK' | 'NOT_CONFIGURED' | 'UNAVAILABLE';

export const DISCOUNT_DIMENSIONS: DiscountBonusDimension[] = ['BRAND', 'COUNTERPARTY', 'PARTNER'];

export const DISCOUNT_FILTER_KEYS: Record<string, OrderAnalyticsFilterKind> = {
    customer: 'CUSTOMER',
    manufacturer: 'MANUFACTURER',
};

export const DISCOUNT_GROUP_KEYS: Record<string, OrderAnalyticsGroupKind> = {
    customer: 'CUSTOMER_GROUP',
    manufacturer: 'MANUFACTURER_GROUP',
};

export interface DiscountBonusFigures {
    revenueNet: string;
    retroBonus: string;
    discount: string | null;
    discountShare: string | null;
    retroBonusShare: string | null;
}

export interface DiscountBonusRow extends DiscountBonusFigures {
    dimensionId: string;
    label: string;
    withoutPartner: boolean;
}

export interface DiscountBonusResult {
    state: OrderAnalyticsState;
    discountsState: DiscountsState;
    rows: DiscountBonusRow[];
    total: DiscountBonusFigures | null;
    limitedToVisibleCustomers: boolean;
    otherCurrencyRows: number;
    discountLinesUnknown: number;
    timedOut: boolean;
}

export interface PartnerFilter {
    ids: string[];
    exclude?: boolean;
}

export interface DiscountBonusExtras {
    entityFilters: OrderAnalyticsEntityFilter[];
    groupFilters: OrderAnalyticsGroupFilter[];
    partnerFilters: PartnerFilter[];
}

// Picked partners carry their id in the token; the server checks the ids against the viewer's partner scope.
export function conditionsToPartnerFilters(conditions: FilterCondition[]): PartnerFilter[] {
    const filters: PartnerFilter[] = [];
    for (const c of conditions) {
        if (c.columnKey !== 'partner' || (c.operator !== 'in' && c.operator !== 'notIn')) continue;
        const values = Array.isArray(c.value) ? c.value : [c.value];
        const ids = values.map(groupTokenId).filter(Boolean);
        if (ids.length) filters.push({ ids, ...(c.operator === 'notIn' ? { exclude: true } : {}) });
    }
    return filters;
}

export function fetchDiscountBonus(
    params: { from: string; to: string; dimension: DiscountBonusDimension },
    extras: DiscountBonusExtras,
): Promise<DiscountBonusResult> {
    const { from, to } = periodInstants(params);
    return adminApi(DiscountBonusReportDocument, {
        input: {
            from,
            to,
            dimension: params.dimension,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            entityFilters: extras.entityFilters.length ? extras.entityFilters : null,
            groupFilters: extras.groupFilters.length ? extras.groupFilters : null,
            partnerFilters: extras.partnerFilters.length ? extras.partnerFilters : null,
        },
    }).then(r => r.discountBonusReport as DiscountBonusResult);
}
