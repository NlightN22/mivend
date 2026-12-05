import {
    LanguageCode,
    Logger,
    PluginCommonModule,
    RuntimeVendureConfig,
    Type,
    VendurePlugin,
} from '@vendure/core';
import { ElasticsearchPlugin } from '@vendure/elasticsearch-plugin';
import { CrossReferenceService } from '@mivend/plugin-cross-reference';
import { AccessControlPlugin } from '@mivend/plugin-access-control';
import { PriceEntryPlugin } from '@mivend/plugin-price-entry';
import { ReservationPlugin } from '@mivend/plugin-reservation';
import gql from 'graphql-tag';

import { codeIndexMappingProperties, codeProductMappings } from './code-index-fields';
import { mapSearchQuery, mapSearchSort } from './code-match-query';
import { InternalCodeMatchesPlugin } from './internal-code-matches.plugin';
import { ExternalSearchPlugin } from './external-search.plugin';
import { SEARCH_API_KEY_ENV } from './search-access';
import { SearchCapabilitiesResolver } from './search-capabilities';
import { SearchResultAvailabilityResolver } from './search-result-availability.resolver';
import { SearchCharacteristicKindsResolver } from './search-characteristic-kinds.resolver';
import { SearchResultResolver } from './search.resolver';
import {
    HAS_ORGANIZATION_FIELD,
    HAS_STOCK_FIELD,
    PRODUCT_HAS_STOCK_FIELD,
    hasOrganizationMapping,
    hasStockMapping,
    productHasStockMapping,
} from './sellable-filter';
import { ShopSearchFacetValuesResolver } from './shop-search-facet-values.resolver';
import { SearchService } from './search.service';
import { getSearchBackend, loggerCtx } from './types';

const codeMatchesSchema = gql`
    "Products matched by an article, part number, manufacturer code, cross reference or code prefix, disjoint and excluded from the full-text items."
    type SearchCodeMatches {
        items: [SearchResult!]!
        total: Int!
    }

    extend type SearchResponse {
        skuMatches: SearchCodeMatches
        partNumberMatches: SearchCodeMatches
        manufacturerCodeMatches: SearchCodeMatches
        crossMatches: SearchCodeMatches
        prefixMatches: SearchCodeMatches
    }
`;

const adminApiSchema = gql`
    ${codeMatchesSchema}

    extend type SearchResult {
        "False when the variant has no organization (seller of record) and cannot be ordered."
        availableForOrder: Boolean!
    }
`;

const shopApiSchema = gql`
    type SearchCapabilities {
        sortKeys: [String!]!
        priceRange: Boolean!
        "False on the internal backend, which accepts and ignores characteristicFilters."
        typedCharacteristicFilters: Boolean!
    }

    enum CharacteristicFilterKind {
        exact
        text
        number
        boolean
    }

    enum CharacteristicKind {
        number
        boolean
        text
        reference
    }

    "Typed characteristic condition: text needs contains, number min and/or max, boolean value; exact values stay facetValueIds."
    input CharacteristicFilterInput {
        key: String!
        kind: CharacteristicFilterKind
        contains: String
        min: Float
        max: Float
        value: Boolean
    }

    extend input SearchInput {
        characteristicFilters: [CharacteristicFilterInput!]
    }

    type CharacteristicKindFacet {
        key: String!
        kind: CharacteristicKind!
        count: Int!
        min: Float
        max: Float
        trueCount: Int
        falseCount: Int
    }

    extend type SearchResponse {
        characteristicKinds: [CharacteristicKindFacet!]!
    }

    extend type Query {
        searchCapabilities: SearchCapabilities!
    }

    ${codeMatchesSchema}

    extend type SearchResult {
        "Why the hit matched; the internal backend fills it for article matches only."
        matchReasons: [String!]
        customerPrice: Int
        compareAtPrice: Int
        discountTiers: [DiscountTier!]!
        stockLevel: String!
    }
`;

// Kept as a function (not a module-level constant) so it is only ever invoked for
// SEARCH_BACKEND=internal — issue #69 requires the two backends never run at once.
function buildElasticsearchPlugin(): Type<unknown> {
    const rawHost = process.env.ELASTICSEARCH_HOST ?? 'http://localhost:9200';
    // ElasticsearchPlugin appends :port to host — strip any existing port from the URL
    const hostUrl = new URL(rawHost);
    const host = `${hostUrl.protocol}//${hostUrl.hostname}`;
    const port = hostUrl.port ? Number(hostUrl.port) : 9200;

    return ElasticsearchPlugin.init({
        host,
        port,
        // A separate prefix keeps a throwaway e2e stack's indices away from the dev contour's.
        indexPrefix: process.env.ELASTICSEARCH_INDEX_PREFIX || 'vendure-',
        indexSettings: {
            analysis: {
                analyzer: {
                    russian_standard: {
                        type: 'russian',
                    },
                },
            },
        },
        indexMappingProperties: {
            productName: {
                type: 'text',
                analyzer: 'russian_standard',
            },
            description: {
                type: 'text',
                analyzer: 'russian_standard',
            },
            'product-fullName': {
                type: 'text',
                analyzer: 'russian_standard',
            },
            'product-oemCodes': {
                type: 'keyword',
            },
            ...codeIndexMappingProperties,
            [HAS_STOCK_FIELD]: {
                type: 'boolean',
            },
            [PRODUCT_HAS_STOCK_FIELD]: {
                type: 'boolean',
            },
            [HAS_ORGANIZATION_FIELD]: {
                type: 'boolean',
            },
        },
        customProductVariantMappings: {
            hasOrganization: hasOrganizationMapping,
            hasStock: hasStockMapping,
        },
        customProductMappings: {
            ...codeProductMappings,
            hasStock: productHasStockMapping,
            fullName: {
                graphQlType: 'String',
                valueFn: product =>
                    ((product.customFields as Record<string, unknown>).fullName as string) ?? '',
            },
            oemCodes: {
                graphQlType: '[String!]',
                valueFn: async (product, _variants, _lang, injector, ctx) => {
                    const service = injector.get(CrossReferenceService);
                    const refs = await service.findByProductId(ctx, Number(product.id));
                    return refs.map(r => r.oemCode);
                },
            },
        },
        searchConfig: {
            mapQuery: (query, input, _searchConfig, _channelId, enabledOnly) =>
                mapSearchQuery(query, input, enabledOnly),
            mapSort: (sort, input) => mapSearchSort(sort, input),
        },
    });
}

@VendurePlugin({
    imports: [PluginCommonModule, PriceEntryPlugin, ReservationPlugin, AccessControlPlugin],
    shopApiExtensions: {
        schema: shopApiSchema,
        resolvers: [
            SearchResultResolver,
            SearchCapabilitiesResolver,
            SearchCharacteristicKindsResolver,
            ShopSearchFacetValuesResolver,
        ],
    },
    adminApiExtensions: {
        schema: adminApiSchema,
        resolvers: [SearchResultAvailabilityResolver],
    },
    providers: [SearchService],
    configuration: (config: RuntimeVendureConfig) => {
        config.customFields.Product = [
            ...(config.customFields.Product ?? []),
            {
                name: 'fullName',
                type: 'string' as const,
                nullable: true,
                label: [{ languageCode: LanguageCode.en, value: 'Full Name' }],
            },
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class SearchPlugin {}

// Decided here at bootstrap, so vendure-config.ts never branches on SEARCH_BACKEND.
// SearchPlugin always added; exactly one of ElasticsearchPlugin/ExternalSearchPlugin, never both.
function buildSearchPlugins(): Array<Type<unknown>> {
    const backend = getSearchBackend();
    if (backend === 'external') {
        for (const name of ['SEARCH_SERVICE_URL', ...Object.values(SEARCH_API_KEY_ENV)]) {
            if (!process.env[name]) {
                throw new Error(
                    `SEARCH_BACKEND=external requires ${name} to be set (see ` +
                        'docs/environments.md) — refusing to start without it.',
                );
            }
        }
        if (!process.env.SEARCH_END_USER_ID_SECRET) {
            Logger.warn(
                'SEARCH_END_USER_ID_SECRET is not set: no X-End-User-Id is sent, search-service ' +
                    'rate limits count every shopper against the single API key.',
                loggerCtx,
            );
        }
        return [SearchPlugin, ExternalSearchPlugin];
    }
    // Before ElasticsearchPlugin: the first registered SearchResponse resolver wins, ours must override its own.
    return [SearchPlugin, InternalCodeMatchesPlugin, buildElasticsearchPlugin()];
}

export const searchPlugins = buildSearchPlugins();
