import { Injector, ProductVariant, RequestContext, StockLevelService } from '@vendure/core';

export const HAS_ORGANIZATION_FIELD = 'variant-hasOrganization';

export const hasOrganizationMapping = {
    graphQlType: 'Boolean!' as const,
    public: false,
    valueFn: (variant: ProductVariant): boolean =>
        (variant.customFields as Record<string, unknown> | undefined)?.organizationId != null,
};

export const HAS_STOCK_FIELD = 'variant-hasStock';

// The plugin's own `inStock` counts core's back-order threshold (ordering above stock), so it is always true.
export const hasStockMapping = {
    graphQlType: 'Boolean!' as const,
    public: false,
    valueFn: async (
        variant: ProductVariant,
        _languageCode: unknown,
        injector: Injector,
        ctx: RequestContext,
    ): Promise<boolean> => {
        const stock = await injector.get(StockLevelService).getAvailableStock(ctx, variant.id);
        return stock.stockOnHand - stock.stockAllocated > 0;
    },
};

// Rewrites the plugin's `inStock` / `productInStock` filters onto the physical-stock field.
export function filterByPhysicalStock<T extends BoolQuery>(query: T): T {
    query.bool.filter = query.bool.filter.map(clause => {
        const term = (clause as { term?: Record<string, unknown> }).term;
        const value = term?.inStock ?? term?.productInStock;
        return value === undefined ? clause : { term: { [HAS_STOCK_FIELD]: value } };
    });
    return query;
}

interface BoolQuery {
    bool: { filter: unknown[] };
}

// A variant without an organization (seller of record) cannot be ordered, so the shop view hides it.
export function restrictToSellable<T extends BoolQuery>(query: T, enabledOnly: boolean): T {
    if (enabledOnly) query.bool.filter.push({ term: { [HAS_ORGANIZATION_FIELD]: true } });
    return query;
}

// A product in a hidden category is invisible to customers; staff searches pass no ids. A filter
// clause, because the code-match modes overwrite `must_not`.
export function excludeHiddenCategories<T extends BoolQuery>(query: T, hiddenIds?: string[]): T {
    if (hiddenIds && hiddenIds.length > 0) {
        query.bool.filter.push({ bool: { must_not: [{ terms: { facetValueIds: hiddenIds } }] } });
    }
    return query;
}
