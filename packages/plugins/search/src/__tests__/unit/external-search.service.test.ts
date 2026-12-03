import { describe, expect, it, Mock, vi } from 'vitest';
import type { Product, RequestContext } from '@vendure/core';
import type { SearchInput } from '@vendure/common/lib/generated-types';

import { ExternalSearchService } from '../../external-search.service';
import { ProductLookupService } from '../../product-lookup.service';
import { ResolveQueryResponseItem, SearchServiceClient } from '../../search-service.client';

function makeItem(overrides: Partial<ResolveQueryResponseItem> = {}): ResolveQueryResponseItem {
    return {
        partOrProductId: 'ext-001',
        sku: 'MOT-5W30-4L',
        canonicalName: 'Motor Oil 5W-30',
        categoryPath: [],
        manufacturerCodes: [],
        hasAvailableOffer: true,
        hasPrice: true,
        matchReasons: ['exactSku'],
        score: 1.5,
        ...overrides,
    };
}

const ctx = {
    languageCode: 'en',
    channel: { defaultCurrencyCode: 'RUB' },
} as unknown as RequestContext;

function makeProduct(id = 1): Product {
    return {
        id,
        translations: [{ languageCode: 'en', name: 'Motor Oil', slug: 'motor-oil' }],
        featuredAsset: null,
        variants: [
            {
                id: 10,
                sku: 'MOT-5W30-4L',
                enabled: true,
                translations: [{ languageCode: 'en', name: 'Motor Oil 4L' }],
                featuredAsset: null,
            },
        ],
    } as unknown as Product;
}

function makeLookup(product: Product | null): {
    findByExternalIds: ReturnType<typeof vi.fn>;
    pickDefaultVariant: ReturnType<typeof vi.fn>;
} {
    return {
        findByExternalIds: vi
            .fn()
            .mockResolvedValue(new Map(product ? [['ext-001', product]] : [])),
        pickDefaultVariant: vi.fn().mockImplementation((p: Product) => p.variants[0]),
    };
}

const noFilters = {
    resolve: vi
        .fn()
        .mockResolvedValue({ manufacturer: [], characteristics: [], unsatisfiable: false }),
};
const noDb = {};
const noHidden = {
    isCategoryHidden: vi.fn().mockResolvedValue(false),
    hiddenCategoryErpIds: vi.fn().mockResolvedValue([]),
};
const noPriceType = { resolveExternalId: vi.fn().mockResolvedValue(null) };

// Issue #69, test-design coverage areas 2 and 3.
describe('ExternalSearchService.search', () => {
    it('returns no items for a facets-only request (take 0) but keeps the total', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 7 }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { term: 'oil', take: 0 } as SearchInput);
        expect(result.items).toEqual([]);
        expect(result.totalItems).toBe(7);
    });

    it('maps the code groups with their totals, keeps matchReasons, and never repeats a product', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({
                items: [makeItem({ matchReasons: ['fullText', 'someFutureReason'] })],
                total: 1,
                skuMatches: {
                    items: [makeItem({ matchReasons: ['exactSku'] })],
                    total: 3,
                },
                partNumberMatches: { items: [], total: 0 },
            }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { term: '48.3855', take: 24 } as SearchInput);
        expect(result.skuMatches?.total).toBe(3);
        expect(result.skuMatches?.items.map(i => i.matchReasons)).toEqual([['exactSku']]);
        expect(result.partNumberMatches).toEqual({ items: [], total: 0 });
        expect(result.manufacturerCodeMatches).toBeUndefined();
        expect(result.items).toEqual([]);
    });

    it('maps the cross and prefix groups and keeps the cross reasons', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({
                items: [],
                total: 0,
                crossMatches: {
                    items: [makeItem({ matchReasons: ['weakCross'], crossStrength: 'weak' })],
                    total: 5,
                },
                prefixMatches: { items: [], total: 2 },
            }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { term: '48.3855', take: 24 } as SearchInput);
        expect(result.crossMatches?.total).toBe(5);
        expect(result.crossMatches?.items.map(i => i.matchReasons)).toEqual([['weakCross']]);
        expect(result.prefixMatches).toEqual({ items: [], total: 2 });
    });

    it.each([
        ['anonymous shopper', {}, 'public'],
        ['signed-in shopper', { activeUserId: 7 }, 'storefront'],
        ['staff on the admin api', { apiType: 'admin', activeUserId: 7 }, 'manager'],
    ])('asks search-service as a %s with %s access', async (_label, extra, access) => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        await service.search(
            { ...ctx, ...extra } as unknown as RequestContext,
            {
                term: 'oil',
            } as SearchInput,
        );
        expect(client.resolveQuery.mock.calls[0]?.[1]).toBe(access);
    });

    it('omits the groups when search-service returns none (text-only query)', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { term: 'oil', take: 24 } as SearchInput);
        expect(result).not.toHaveProperty('skuMatches');
        expect(result.items).toHaveLength(1);
    });

    it('skips an unsynced code hit without failing the group', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({
                items: [],
                total: 0,
                skuMatches: { items: [makeItem({ partOrProductId: 'ext-unknown' })], total: 1 },
            }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { term: 'A1', take: 24 } as SearchInput);
        expect(result.skuMatches).toEqual({ items: [], total: 1 });
    });

    it('skips a search-service item with no matching Product.customFields.externalId, without erroring', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const lookup = makeLookup(null);
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, { term: 'oil' } as SearchInput);

        expect(result.items).toEqual([]);
        expect(result.totalItems).toBe(1);
    });

    it('passes includeDisabled through to the lookup (shop excludes disabled, admin includes)', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const lookup = makeLookup(makeProduct());
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        await service.search(ctx, { term: 'oil' } as SearchInput);
        await service.search(ctx, { term: 'oil' } as SearchInput, true);

        expect(lookup.findByExternalIds).toHaveBeenNthCalledWith(1, ctx, ['ext-001'], false);
        expect(lookup.findByExternalIds).toHaveBeenNthCalledWith(2, ctx, ['ext-001'], true);
    });

    it('asks search-service for organization-backed products only in the shop view', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        await service.search(ctx, { term: 'oil' } as SearchInput);
        await service.search(ctx, { term: 'oil' } as SearchInput, true);

        expect(client.resolveQuery).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ requireOrganization: true }),
            'public',
            undefined,
        );
        expect(client.resolveQuery.mock.calls[1][0]).not.toHaveProperty('requireOrganization');
    });

    it('uses search-service total and keeps its ranking order with one batched lookup', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({
                items: [
                    makeItem({ partOrProductId: 'ext-b', score: 2 }),
                    makeItem({ partOrProductId: 'ext-missing', score: 1.8 }),
                    makeItem({ partOrProductId: 'ext-a', score: 1 }),
                ],
                total: 500,
            }),
        };
        const lookup = {
            findByExternalIds: vi.fn().mockResolvedValue(
                new Map([
                    ['ext-a', makeProduct(1)],
                    ['ext-b', makeProduct(2)],
                ]),
            ),
            pickDefaultVariant: vi.fn().mockImplementation((p: Product) => p.variants[0]),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, { term: 'oil' } as SearchInput);

        expect(lookup.findByExternalIds).toHaveBeenCalledTimes(1);
        expect(lookup.findByExternalIds).toHaveBeenCalledWith(
            ctx,
            ['ext-b', 'ext-missing', 'ext-a'],
            false,
        );
        expect(result.items.map(i => i.productId)).toEqual(['2', '1']);
        expect(result.totalItems).toBe(500);
    });

    it('maps a matched item to a SearchResult using the product single/default variant', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const lookup = makeLookup(makeProduct());
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, { term: 'oil' } as SearchInput);

        expect(result.items).toHaveLength(1);
        expect(result.items[0]).toMatchObject({
            sku: 'MOT-5W30-4L',
            productId: '1',
            productVariantId: '10',
            productName: 'Motor Oil',
            slug: 'motor-oil',
            price: { value: 0 },
            priceWithTax: { value: 0 },
            currencyCode: 'RUB',
            facetIds: [],
            facetValueIds: [],
            collectionIds: [],
            score: 1.5,
        });
    });

    it('skips a matched product with no enabled variant (audit finding, mivend.audit.70)', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const lookup = {
            findByExternalIds: vi.fn().mockResolvedValue(new Map([['ext-001', makeProduct()]])),
            pickDefaultVariant: vi.fn().mockReturnValue(undefined),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, { term: 'oil' } as SearchInput);

        expect(result.items).toEqual([]);
    });

    it('returns an empty, valid SearchResponse for an empty search-service result', async () => {
        const client = { resolveQuery: vi.fn().mockResolvedValue({ items: [], total: 0 }) };
        const lookup = makeLookup(null);
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, { term: 'no-match-xyz' } as SearchInput);

        expect(result).toEqual({
            items: [],
            totalItems: 0,
            facetValues: [],
            collections: [],
            characteristicKinds: [],
        });
        expect(lookup.findByExternalIds).toHaveBeenCalledWith(ctx, [], false);
    });

    // Under SEARCH_BACKEND=external, facet filters must degrade gracefully, never throw.
    // A throw here turns any storefront facet selection into a hard shop-api failure.
    it('degrades to a plain free-text search instead of throwing when a facet filter is present', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const lookup = makeLookup(makeProduct());
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, {
            term: 'oil',
            facetValueFilters: [{ and: 'fv-1' }],
        } as SearchInput);

        expect(result.items).toHaveLength(1);
        expect(client.resolveQuery).toHaveBeenCalledWith(
            expect.objectContaining({ query: 'oil' }),
            'public',
            undefined,
        );
    });

    it('browses by category with an empty query and returns mapped manufacturer facets', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({
                items: [makeItem()],
                total: 410,
                facets: { manufacturer: [{ value: 'mfr-1', count: 3 }] },
            }),
        };
        const filters = {
            resolve: vi.fn().mockResolvedValue({
                categoryId: 'cat-erp',
                manufacturer: [],
                characteristics: [],
            }),
        };
        const facetValue = { id: 7, code: 'mfr-1', translations: [{ name: 'Acme' }] };
        const getMany = vi.fn().mockResolvedValue([facetValue]);
        const qb: Record<string, unknown> = {};
        for (const m of ['leftJoinAndSelect', 'where', 'andWhere', 'take']) qb[m] = () => qb;
        qb.getMany = getMany;
        const db = { getRepository: () => ({ createQueryBuilder: () => qb }) };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            filters as never,
            db as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, { collectionSlug: 'cat-erp' } as SearchInput);

        expect(client.resolveQuery).toHaveBeenCalledWith(
            expect.objectContaining({ query: '', categoryId: 'cat-erp' }),
            'public',
            undefined,
        );
        expect(result.totalItems).toBe(410);
        expect(result.facetValues).toEqual([{ facetValue, count: 3 }]);
    });

    it('sends typed filters alone to search-service and returns the characteristic kinds', async () => {
        const kinds = [{ key: 'Diameter', kind: 'number', count: 2, min: 1, max: 9 }];
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({
                items: [],
                total: 0,
                facets: { manufacturer: [], characteristicKinds: kinds },
            }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(null) as unknown as ProductLookupService,
            noFilters as never,
            {} as never,
            noPriceType as never,
            noHidden as never,
        );

        const result = await service.search(ctx, {
            characteristicFilters: [{ key: 'Diameter', kind: 'number', min: 1 }],
        } as SearchInput);

        expect(client.resolveQuery).toHaveBeenCalledWith(
            expect.objectContaining({
                filters: { characteristics: [{ key: 'Diameter', kind: 'number', min: 1 }] },
            }),
            'public',
            undefined,
        );
        expect(result.characteristicKinds).toEqual(kinds);
    });

    it('lists the catalog from the local DB when there is no query, category or filter', async () => {
        const client = { resolveQuery: vi.fn() };
        const lookup = {
            ...makeLookup(null),
            browse: vi.fn().mockResolvedValue({ products: [makeProduct()], total: 1588 }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { take: 24, skip: 48 } as SearchInput);
        expect(client.resolveQuery).not.toHaveBeenCalled();
        expect(lookup.browse).toHaveBeenCalledWith(
            ctx,
            { skip: 48, take: 24, sortByName: null },
            false,
        );
        expect(result.totalItems).toBe(1588);
        expect(result.items).toHaveLength(1);
        expect(result.items[0].productName).toBe('Motor Oil');
    });

    it('passes a name sort through to the local listing', async () => {
        const lookup = {
            ...makeLookup(null),
            browse: vi.fn().mockResolvedValue({ products: [], total: 0 }),
        };
        const service = new ExternalSearchService(
            { resolveQuery: vi.fn() } as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        await service.search(ctx, { sort: { name: 'DESC' } } as SearchInput);
        expect(lookup.browse).toHaveBeenCalledWith(
            ctx,
            expect.objectContaining({ sortByName: 'DESC' }),
            false,
        );
    });

    it('sends a price range with no query to search-service instead of the local listing', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const lookup = {
            ...makeLookup(makeProduct()),
            browse: vi.fn(),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            { resolveExternalId: vi.fn().mockResolvedValue(null) } as never,
            noHidden as never,
        );
        await service.search(ctx, {
            priceRangeWithTax: { min: 1000, max: 5000 },
            sort: { price: 'DESC' },
        } as SearchInput);
        expect(lookup.browse).not.toHaveBeenCalled();
        expect(client.resolveQuery).toHaveBeenCalledWith(
            expect.objectContaining({
                sort: 'priceDesc',
                filters: { priceRange: { min: 10, max: 50 } },
            }),
            'public',
            undefined,
        );
    });

    it('passes the viewer warehouse ids to the local listing when the in-stock filter is on', async () => {
        const client = { resolveQuery: vi.fn() };
        const lookup = {
            ...makeLookup(null),
            browse: vi.fn().mockResolvedValue({ products: [makeProduct()], total: 7 }),
        };
        const filters = {
            resolve: vi.fn().mockResolvedValue({
                manufacturer: [],
                characteristics: [],
                warehouseIds: ['wh-1', 'wh-2'],
                unsatisfiable: false,
            }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            filters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, {
            inStock: true,
            skip: 24,
            take: 12,
            sort: { name: 'ASC' },
        } as SearchInput);
        expect(client.resolveQuery).not.toHaveBeenCalled();
        expect(lookup.browse).toHaveBeenCalledWith(
            ctx,
            { skip: 24, take: 12, sortByName: 'ASC', inStockWarehouseErpIds: ['wh-1', 'wh-2'] },
            false,
        );
        expect(result.totalItems).toBe(7);
        expect(result.items).toHaveLength(1);
    });

    it('returns empty for the bare in-stock catalog when the viewer has no warehouses', async () => {
        const lookup = { ...makeLookup(null), browse: vi.fn() };
        const filters = {
            resolve: vi.fn().mockResolvedValue({
                manufacturer: [],
                characteristics: [],
                warehouseIds: [],
                unsatisfiable: false,
            }),
        };
        const service = new ExternalSearchService(
            { resolveQuery: vi.fn() } as unknown as SearchServiceClient,
            lookup as unknown as ProductLookupService,
            filters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, { inStock: true } as SearchInput);
        expect(result.items).toEqual([]);
        expect(result.totalItems).toBe(0);
        expect(lookup.browse).not.toHaveBeenCalled();
    });

    it('returns an empty result without calling search-service when a requested filter is unsatisfiable', async () => {
        const client = { resolveQuery: vi.fn() };
        const filters = {
            resolve: vi
                .fn()
                .mockResolvedValue({ manufacturer: [], characteristics: [], unsatisfiable: true }),
        };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(null) as unknown as ProductLookupService,
            filters as never,
            noDb as never,
            noPriceType as never,
            noHidden as never,
        );
        const result = await service.search(ctx, {
            term: 'oil',
            collectionSlug: 'bogus',
        } as SearchInput);
        expect(result).toMatchObject({ items: [], totalItems: 0 });
        expect(client.resolveQuery).not.toHaveBeenCalled();
    });
});

describe('ExternalSearchService price type', () => {
    interface BuildResult {
        client: { resolveQuery: Mock };
        priceTypes: { resolveExternalId: Mock };
        service: ExternalSearchService;
    }

    function build(priceTypeId: string | null): BuildResult {
        const client = { resolveQuery: vi.fn().mockResolvedValue({ items: [], total: 0 }) };
        const priceTypes = { resolveExternalId: vi.fn().mockResolvedValue(priceTypeId) };
        const service = new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(null) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            priceTypes as never,
            noHidden as never,
        );
        return { client, priceTypes, service };
    }

    it('sends priceTypeId with a price sort', async () => {
        const { client, service } = build('guid-1');
        await service.search(ctx, { term: 'oil', sort: { price: 'ASC' } } as SearchInput);
        expect(client.resolveQuery.mock.calls[0][0]).toMatchObject({ priceTypeId: 'guid-1' });
    });

    it('does not resolve a price type for a request without price criteria', async () => {
        const { client, priceTypes, service } = build('guid-1');
        await service.search(ctx, { term: 'oil' } as SearchInput);
        expect(priceTypes.resolveExternalId).not.toHaveBeenCalled();
        expect(client.resolveQuery.mock.calls[0][0]).not.toHaveProperty('priceTypeId');
    });

    it('omits priceTypeId when unresolved', async () => {
        const { client, service } = build(null);
        await service.search(ctx, { term: 'oil', sort: { price: 'DESC' } } as SearchInput);
        expect(client.resolveQuery.mock.calls[0][0]).not.toHaveProperty('priceTypeId');
    });
});

describe('ExternalSearchService hidden categories', () => {
    const withCategory = {
        resolve: vi.fn().mockResolvedValue({
            categoryId: 'c1',
            manufacturer: [],
            characteristics: [],
            unsatisfiable: false,
        }),
    };
    const build = (hidden: boolean, client: object): ExternalSearchService =>
        new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            withCategory as never,
            noDb as never,
            noPriceType as never,
            {
                isCategoryHidden: vi.fn().mockResolvedValue(hidden),
                hiddenCategoryErpIds: vi.fn().mockResolvedValue(['h1', 'h2']),
            } as never,
        );

    it('answers a hidden category with an empty result without calling search-service', async () => {
        const client = { resolveQuery: vi.fn() };
        const result = await build(true, client).search(ctx, { term: 'oil' } as SearchInput);
        expect(result).toEqual({ items: [], totalItems: 0, facetValues: [], collections: [] });
        expect(client.resolveQuery).not.toHaveBeenCalled();
    });

    it('lets staff search a hidden category', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const result = await build(true, client).search(ctx, { term: 'oil' } as SearchInput, true);
        expect(client.resolveQuery).toHaveBeenCalled();
        expect(result.items).toHaveLength(1);
    });

    it('searches a visible category normally', async () => {
        const client = {
            resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
        };
        const result = await build(false, client).search(ctx, { term: 'oil' } as SearchInput);
        expect(result.items).toHaveLength(1);
    });
});

describe('ExternalSearchService excludeCategoryIds', () => {
    const make = (client: object, ids: string[]): ExternalSearchService =>
        new ExternalSearchService(
            client as unknown as SearchServiceClient,
            makeLookup(makeProduct()) as unknown as ProductLookupService,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            {
                isCategoryHidden: vi.fn().mockResolvedValue(false),
                hiddenCategoryErpIds: vi.fn().mockResolvedValue(ids),
            } as never,
        );
    const client = (): { resolveQuery: Mock } => ({
        resolveQuery: vi.fn().mockResolvedValue({ items: [makeItem()], total: 1 }),
    });

    it('sends the hidden category ids with every shop query', async () => {
        const c = client();
        await make(c, ['h1', 'h2']).search(ctx, { term: 'oil' } as SearchInput);
        expect(c.resolveQuery).toHaveBeenCalledWith(
            expect.objectContaining({ excludeCategoryIds: ['h1', 'h2'] }),
            'public',
            undefined,
        );
    });

    it('omits the field when nothing is hidden and for staff searches', async () => {
        const none = client();
        await make(none, []).search(ctx, { term: 'oil' } as SearchInput);
        expect(none.resolveQuery.mock.calls[0][0]).not.toHaveProperty('excludeCategoryIds');
        const staff = client();
        await make(staff, ['h1']).search(ctx, { term: 'oil' } as SearchInput, true);
        expect(staff.resolveQuery.mock.calls[0][0]).not.toHaveProperty('excludeCategoryIds');
    });

    it('does not turn the exclusion alone into a search-service browse request', async () => {
        const c = client();
        const browse = vi.fn().mockResolvedValue({ products: [], total: 0 });
        const service = new ExternalSearchService(
            c as never,
            { ...makeLookup(null), browse } as never,
            noFilters as never,
            noDb as never,
            noPriceType as never,
            { isCategoryHidden: vi.fn(), hiddenCategoryErpIds: async () => ['h1'] } as never,
        );
        await service.search(ctx, {} as SearchInput);
        expect(c.resolveQuery).not.toHaveBeenCalled();
        expect(browse).toHaveBeenCalled();
    });
});
