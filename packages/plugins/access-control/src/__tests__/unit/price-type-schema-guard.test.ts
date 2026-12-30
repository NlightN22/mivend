import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// A new price-bearing GraphQL field must be classified here (and gated by PriceTypeAccessService
// when it can reveal a price type or a value of one); an unlisted field fails this test (#235).
const PLUGINS = join(__dirname, '../../../..');
const FIELD =
    /^\s*([A-Za-z_]*(?:[Pp]rice|[Ff]loor|[Mm]argin|[Mm]arkup|[Pp]rofit)[A-Za-z_]*)\s*(?:\([^)]*\))?\s*:/gm;

const INVENTORY: Record<string, string> = {
    'access-control/src/access-control.schema.ts::defaultPriceTypeId':
        'branch settings, ReadSettings editor; id only',
    'access-control/src/access-control.schema.ts::visiblePriceTypeIds':
        'branch settings, ReadSettings editor; ids only',
    'acquiring/src/api/admin.schema.ts::linePriceWithTax':
        'order line amount of the order own type',
    'acquiring/src/api/admin.schema.ts::unitPriceWithTax':
        'order line amount of the order own type',
    'acquiring/src/api/shop.schema.ts::linePriceWithTax': 'storefront: own order line amount',
    'acquiring/src/api/shop.schema.ts::unitPriceWithTax': 'storefront: own order line amount',
    'counterparty/src/contract-edit.schema.ts::priceTypeId':
        'contract card of a visible counterparty (ReadCounterparty); the ERP id of the contract own type, no price',
    'counterparty/src/contract-edit.schema.ts::contractDefaultPriceType':
        'ReadCounterparty and a visible counterparty; the external id is returned only when PriceTypeAccessService allows it, else null; no price',
    'counterparty/src/counterparty.schema.ts::priceType':
        'admin: CounterpartyPriceTypeResolver (null without access)',
    'counterparty/src/visibility/visibility.schema.ts::priceTypeGapCounterparties':
        'lists counterparties without a resolved type; exposes no price type',
    'counterparty/src/trading-point.schema.ts::priceType':
        'storefront: the customer own counterparty type',
    'price-entry/src/order-line-discount.schema.ts::targetUnitPrice':
        'AdjustPriceWithinLimit: staff input of reduceOrderLineDiscount, not a read',
    'price-entry/src/discount-setup.schema.ts::priceTypeCode':
        'DiscountSetupListService: setups of a price type outside the allowed codes are neither listed nor counted',
    'price-entry/src/price-decision-trace.schema.ts::basePrice':
        'staff, ReadOrder and order visibility: the stored decision of an order line, the order own type',
    'price-entry/src/price-decision-trace.schema.ts::matchesCurrentPrice':
        'staff, ReadOrder and order visibility: the stored decision of an order line, the order own type',
    'price-entry/src/price-decision-trace.schema.ts::priceTypeCode':
        'staff, ReadOrder and order visibility: the stored decision of an order line, the order own type',
    'price-entry/src/order-line-ladder-trace.schema.ts::basePrice':
        'staff, ReadOrder and order visibility: the order own type of a draft line, no floor type',
    'price-entry/src/order-line-ladder-trace.schema.ts::customerPrice':
        'staff, ReadOrder and order visibility: the order own customer price of a draft line, no floor',
    'price-entry/src/order-line-ladder-trace.schema.ts::priceTypeCode':
        'staff, ReadOrder and order visibility: the order own type of a draft line',
    'partners/src/api/partners.schema.ts::priceTypeId':
        'partner card, ReadPartners and partner scope; id only, no price (as contract priceTypeId)',
    'partners/src/api/partners.schema.ts::setPartnerPriceType':
        'EditPartners and partner scope; PartnerPriceTypeService asserts the type is an allowed active selling type',
    'price-entry/src/order-line-discount.schema.ts::referencePrice':
        'AdjustPriceWithinLimit and order visibility: the order own price before commercial rules, no floor type',
    'price-entry/src/order-line-discount.schema.ts::unitPrice':
        'AdjustPriceWithinLimit and order visibility: the price of the order line itself',
    'price-entry/src/price-decision-trace.schema.ts::runningPrice':
        'staff, ReadOrder and order visibility: price after a stacking step, derived from basePrice of the same row',
    'price-entry/src/price-decision-trace.schema.ts::setMatchesCurrentPrices':
        'staff, ReadOrder and order visibility: the stored decision of an order line, the order own type',
    'price-entry/src/price-decision-trace.schema.ts::storedUnitPrice':
        'staff, ReadOrder and order visibility: the stored decision of an order line, the order own type',
    'price-entry/src/price-decision-trace.schema.ts::unitPrice':
        'staff, ReadOrder and order visibility: the stored decision of an order line, the order own type',
    'price-entry/src/price-entry.schema.ts::allowsBelowFloor':
        'RequestDiscountGrantApproval (input flag, no price value)',
    'price-entry/src/price-entry.schema.ts::bulkUpsertPriceEntries':
        'PriceEntryAdminResolver: every code asserted',
    'price-entry/src/price-entry.schema.ts::compareAtPrice': 'storefront: own price type',
    'price-entry/src/price-entry.schema.ts::customerPrice': 'storefront: own price type',
    'price-entry/src/price-entry.schema.ts::fixedPrice':
        'discount rule and grant rows filtered by allowed codes; input field asserts the code',
    'price-entry/src/price-entry.schema.ts::floorPrice': 'ReadConfidentialPriceTypes',
    'price-entry/src/price-entry.schema.ts::floorPricesForVariants': 'ReadConfidentialPriceTypes',
    'price-entry/src/price-entry.schema.ts::price':
        'value of an entry the caller was allowed to request',
    'price-entry/src/price-entry.schema.ts::priceEntriesForVariants': 'assertCodeAllowed',
    'price-entry/src/client-terms.schema.ts::fixedPrice':
        'storefront: the unit price agreed with the caller own counterparty, owner scope only',
    'price-entry/src/client-terms.schema.ts::price':
        'storefront: the winner of an own order line, the order own type, owner scope only',
    'price-entry/src/client-terms.schema.ts::priceExplanation':
        'storefront: only a line of an order of the caller own counterparty, winner only',
    'price-entry/src/client-terms.schema.ts::priceExplanationForVariant':
        'storefront: the winner of the caller own price for the variant, own counterparty only',
    'price-entry/src/client-terms.schema.ts::referencePrice':
        'storefront: the list price the customer already sees on its own order line',
    'price-entry/src/discount-registry.schema.ts::allowsBelowFloor':
        'RequestDiscountGrantApproval request flag shown on the registry row, no price value',
    'price-entry/src/discount-registry.schema.ts::belowFloor':
        'registry filter by the below-floor request flag, no price value',
    'rebate/src/rebate-program.schema.ts::belowFloorAllowed':
        'rebate program flag shown to the approver, no price value',
    'rebate/src/rebate.schema.ts::belowFloorAllowed':
        'rebate agreement flag shown to the approver, no price value',
    'price-entry/src/discount-registry.schema.ts::fixedPrice':
        'registry row, rows filtered by allowed codes',
    'price-entry/src/discount-registry.schema.ts::priceType':
        'registry filter/sort by price type code, rows already filtered by allowed codes',
    'price-entry/src/discount-registry.schema.ts::priceTypeCode':
        'discount rule/registry/entry types, filtered by allowed codes',
    'price-entry/src/marketing-activity.schema.ts::fixedPrice':
        'marketing activity type and input, rows filtered by allowed codes; creating checks the code is allowed',
    'price-entry/src/marketing-activity.schema.ts::fixedPriceProductIds':
        'product ids of a fixed price, no price value; rows filtered by allowed codes',
    'price-entry/src/marketing-activity.schema.ts::priceTypeCodes':
        'every type of the activity, cut to PriceTypeAccessService.allowedCodes of the reader in the field resolver',
    'price-entry/src/marketing-activity.schema.ts::priceTypeCode':
        'marketing activity type and input, rows filtered by allowed codes; creating checks the code is allowed',
    'price-entry/src/price-entry.schema.ts::priceTypeCode':
        'discount rule/registry/entry types, filtered by allowed codes',
    'price-entry/src/price-entry.schema.ts::priceTypeCodes': 'PriceTypeAccessService.allowedCodes',
    'price-entry/src/price-entry.schema.ts::specialTermsPriceType':
        'RequestDiscountGrantApproval and SpecialTermsPriceTypeService: only the own contract type of a customer the caller sees, no price',
    'price-entry/src/price-entry.schema.ts::requestPriceAdjustment':
        'mutation, decision only, floor never returned',
    'price-entry/src/price-entry.schema.ts::upsertPriceEntry': 'assertCodeAllowed',
    'retro-bonus/src/retro-bonus.plugin.ts::priceTypeErpId':
        'RetroBonusRulePriceTypeResolver (null without access)',
    'reservation/src/order-line-edit.schema.ts::customerPrice':
        'orderLineQuote: the order own customer type, UpdateOrder and order visibility, no floor',
    'reservation/src/order-line-edit.schema.ts::referencePrice':
        'orderLineQuote: equals the order own customer price, same gate',
    'search/src/external-search.schema.ts::priceRangeWithTax':
        'storefront search by the viewer own type; staff via SearchPriceTypeService',
    'search/src/search.plugin.ts::compareAtPrice': 'storefront: own price type',
    'search/src/search.plugin.ts::customerPrice': 'storefront: own price type',
    'search/src/search.plugin.ts::priceRange': 'storefront search by the viewer own type',
};

function walk(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        if (name === 'node_modules' || name === 'dist' || name === '__tests__') return [];
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : [path];
    });
}

function priceFields(): string[] {
    const found = new Set<string>();
    for (const plugin of readdirSync(PLUGINS)) {
        const src = join(PLUGINS, plugin, 'src');
        if (!exists(src)) continue;
        for (const file of walk(src)) {
            const isGraphql = file.endsWith('.graphql');
            if (!isGraphql && !file.endsWith('.ts')) continue;
            const text = readFileSync(file, 'utf8');
            const blocks = isGraphql ? [text] : [...text.matchAll(/gql`([^`]*)`/g)].map(m => m[1]);
            for (const block of blocks) {
                for (const m of block.matchAll(FIELD)) {
                    found.add(`${relative(PLUGINS, file)}::${m[1]}`);
                }
            }
        }
    }
    return [...found].sort();
}

function exists(path: string): boolean {
    try {
        return statSync(path).isDirectory();
    } catch {
        return false;
    }
}

describe('price-bearing GraphQL fields are all classified (#235)', () => {
    it('has no unclassified price field', () => {
        const unlisted = priceFields().filter(f => !(f in INVENTORY));
        expect(unlisted).toEqual([]);
    });

    it('has no stale inventory entry', () => {
        const current = new Set(priceFields());
        expect(Object.keys(INVENTORY).filter(k => !current.has(k))).toEqual([]);
    });
});
