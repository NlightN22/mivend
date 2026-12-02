import { reactive, ref, type Ref } from 'vue';
import {
    collectionsByIds,
    fetchRangeFacets,
    productsByIds,
    type RangeFacet,
    type RangeOption,
    type RangeProduct,
} from '../api/territoryProduct';
import type { RuleDraft } from '../api/territoryProductRules';

export type LabelKind = 'collections' | 'brands' | 'products';

export interface RangeLabels {
    names: Record<LabelKind, Record<string, string>>;
    facets: Ref<RangeFacet[]>;
    remember: (kind: LabelKind, options: RangeOption[]) => void;
    rememberProducts: (products: RangeProduct[]) => void;
    resolve: (drafts: RuleDraft[]) => Promise<void>;
    valueName: (valueId: string) => string;
}

// Names of ids kept in rules; a brand has no lookup by id, so it is known only once seen in a search.
export function useRangeLabels(): RangeLabels {
    const names = reactive<Record<LabelKind, Record<string, string>>>({
        collections: {},
        brands: {},
        products: {},
    });
    const facets = ref<RangeFacet[]>([]);

    const remember = (kind: LabelKind, options: RangeOption[]): void => {
        for (const o of options) names[kind][o.id] = o.label;
    };
    const rememberProducts = (products: RangeProduct[]): void => {
        remember('products', products);
        remember(
            'brands',
            products.flatMap(p => (p.manufacturer ? [p.manufacturer] : [])),
        );
    };

    async function resolve(drafts: RuleDraft[]): Promise<void> {
        const missing = (kind: LabelKind, ids: string[]): string[] =>
            [...new Set(ids)].filter(id => !(id in names[kind]));
        try {
            if (!facets.value.length) facets.value = await fetchRangeFacets();
            remember(
                'collections',
                await collectionsByIds(
                    missing(
                        'collections',
                        drafts.flatMap(d => d.collectionIds),
                    ),
                ),
            );
            rememberProducts(
                await productsByIds(
                    missing(
                        'products',
                        drafts.flatMap(d => d.productIds),
                    ),
                ),
            );
        } catch (e) {
            console.warn('[territories] could not resolve the range names:', e);
        }
    }

    function valueName(valueId: string): string {
        for (const facet of facets.value) {
            const value = facet.values.find(v => v.id === valueId);
            if (value) return `${facet.name}: ${value.name}`;
        }
        return `#${valueId}`;
    }

    return { names, facets, remember, rememberProducts, resolve, valueName };
}
