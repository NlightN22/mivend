import { describe, expect, it, vi } from 'vitest';
import { getPluginAPIExtensions } from '@vendure/core';
import { ElasticsearchService } from '@vendure/elasticsearch-plugin/lib/src/elasticsearch.service';

type Cls = abstract new (...args: never[]) => unknown;
const reflect = Reflect as unknown as { getMetadata(key: string, target: object): unknown };

// Order decides which SearchResponse resolver wins; ours must come before Elasticsearch's own.
describe('SearchResponse resolver precedence (internal backend)', () => {
    it('registers our SearchResponse resolver before the Elasticsearch one', async () => {
        vi.resetModules();
        process.env.SEARCH_BACKEND = 'internal';
        const { searchPlugins } = await import('../../search.plugin');
        const { ShopSearchFacetValuesResolver } =
            await import('../../shop-search-facet-values.resolver');
        const resolvers = getPluginAPIExtensions(searchPlugins, 'shop').flatMap(
            e => (typeof e.resolvers === 'function' ? e.resolvers() : (e.resolvers ?? [])) as Cls[],
        );
        const forSearchResponse = resolvers.filter(
            r => reflect.getMetadata('graphql:resolver_type', r) === 'SearchResponse',
        );
        const withFacetValues = forSearchResponse.filter(r =>
            Object.getOwnPropertyNames(r.prototype).includes('facetValues'),
        );
        expect(withFacetValues.length).toBeGreaterThan(1);
        expect(withFacetValues[0]).toBe(ShopSearchFacetValuesResolver);
    }, 20000);

    it('registers our shop `search` query before the Elasticsearch one', async () => {
        vi.resetModules();
        process.env.SEARCH_BACKEND = 'internal';
        const { searchPlugins } = await import('../../search.plugin');
        const { InternalShopSearchResolver } = await import('../../internal-shop-search.resolver');
        const resolvers = getPluginAPIExtensions(searchPlugins, 'shop').flatMap(
            e => (typeof e.resolvers === 'function' ? e.resolvers() : (e.resolvers ?? [])) as Cls[],
        );
        const withSearch = resolvers.filter(r =>
            Object.getOwnPropertyNames(r.prototype).includes('search'),
        );
        expect(withSearch.length).toBeGreaterThan(1);
        expect(withSearch[0]).toBe(InternalShopSearchResolver);
    }, 20000);

    it('registers the code-group resolvers on SearchResponse for both APIs (#307)', async () => {
        vi.resetModules();
        process.env.SEARCH_BACKEND = 'internal';
        const { searchPlugins } = await import('../../search.plugin');
        for (const api of ['shop', 'admin'] as const) {
            const resolvers = getPluginAPIExtensions(searchPlugins, api).flatMap(
                e =>
                    (typeof e.resolvers === 'function'
                        ? e.resolvers()
                        : (e.resolvers ?? [])) as Cls[],
            );
            const methods = resolvers
                .filter(r => reflect.getMetadata('graphql:resolver_type', r) === 'SearchResponse')
                .flatMap(r => Object.getOwnPropertyNames(r.prototype));
            for (const field of ['skuMatches', 'partNumberMatches', 'manufacturerCodeMatches']) {
                expect(methods).toContain(field);
            }
        }
    }, 20000);

    it('leaves the code groups to the parent under the external backend', async () => {
        vi.resetModules();
        process.env.SEARCH_BACKEND = 'external';
        process.env.SEARCH_SERVICE_URL = 'http://search.test';
        process.env.SEARCH_SERVICE_API_KEY_PUBLIC = 'key';
        process.env.SEARCH_SERVICE_API_KEY_STOREFRONT = 'key';
        process.env.SEARCH_SERVICE_API_KEY_MANAGER = 'key';
        const { searchPlugins } = await import('../../search.plugin');
        const resolvers = getPluginAPIExtensions(searchPlugins, 'shop').flatMap(
            e => (typeof e.resolvers === 'function' ? e.resolvers() : (e.resolvers ?? [])) as Cls[],
        );
        const methods = resolvers
            .filter(r => reflect.getMetadata('graphql:resolver_type', r) === 'SearchResponse')
            .flatMap(r => Object.getOwnPropertyNames(r.prototype));
        expect(methods).not.toContain('skuMatches');
        process.env.SEARCH_BACKEND = 'internal';
    }, 20000);

    it('keeps the deep-imported ElasticsearchService with the methods our resolver calls', () => {
        expect(ElasticsearchService.prototype.facetValues).toBeTypeOf('function');
        expect(ElasticsearchService.prototype.collections).toBeTypeOf('function');
    });

    it('asks ModuleRef for the ElasticsearchService class with strict:false', async () => {
        const { ShopSearchFacetValuesResolver } =
            await import('../../shop-search-facet-values.resolver');
        const facetValues = vi.fn().mockResolvedValue([]);
        const get = vi.fn().mockReturnValue({ facetValues });
        const resolver = new ShopSearchFacetValuesResolver(
            { findHiddenIds: async () => new Set() } as never,
            { get } as never,
        );
        await resolver.facetValues({} as never, { input: {} as never });
        expect(get).toHaveBeenCalledWith(ElasticsearchService, { strict: false });
        expect(facetValues).toHaveBeenCalledOnce();
    }, 20000);
});
