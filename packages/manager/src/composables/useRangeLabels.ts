import { reactive, ref, type Ref } from 'vue';
import {
    brandsByIds,
    collectionsByIds,
    fetchCharacteristicKeys,
    fetchRangeFacets,
    productsByIds,
    type CharacteristicKey,
    type RangeFacet,
    type RangeOption,
    type RangeProduct,
} from '../api/territoryProduct';
import type { RuleDraft } from '../api/territoryProductRules';

export type LabelKind = 'collections' | 'brands' | 'products';

export interface RangeLabels {
    names: Record<LabelKind, Record<string, string>>;
    facets: Ref<RangeFacet[]>;
    characteristicKeys: Ref<CharacteristicKey[]>;
    remember: (kind: LabelKind, options: RangeOption[]) => void;
    rememberProducts: (products: RangeProduct[]) => void;
    resolve: (drafts: RuleDraft[]) => Promise<void>;
    loadFacets: () => Promise<void>;
    valueName: (valueId: string) => string;
}

// Names of the ids kept in rules, read once per id and remembered.
export function useRangeLabels(): RangeLabels {
    const names = reactive<Record<LabelKind, Record<string, string>>>({
        collections: {},
        brands: {},
        products: {},
    });
    const facets = ref<RangeFacet[]>([]);
    const characteristicKeys = ref<CharacteristicKey[]>([]);

    const remember = (kind: LabelKind, options: RangeOption[]): void => {
        for (const o of options) names[kind][o.id] = o.label;
    };
    const rememberProducts = (products: RangeProduct[]): void => remember('products', products);

    // Names of keys are display and choice help only: a failure leaves the list empty.
    async function loadCharacteristicKeys(): Promise<void> {
        if (characteristicKeys.value.length) return;
        try {
            characteristicKeys.value = await fetchCharacteristicKeys();
        } catch (e) {
            console.warn('[territories] could not load the characteristic keys:', e);
        }
    }

    let facetsLoading: Promise<void> | null = null;
    // The whole property directory is heavy on the server: read it only when a rule shows properties.
    function loadFacets(): Promise<void> {
        if (facets.value.length) return Promise.resolve();
        facetsLoading ??= fetchRangeFacets()
            .then(list => {
                facets.value = list;
            })
            .catch(e => console.warn('[territories] could not load the property facets:', e))
            .finally(() => {
                facetsLoading = null;
            });
        return facetsLoading;
    }

    async function resolve(drafts: RuleDraft[]): Promise<void> {
        void loadCharacteristicKeys();
        const missing = (kind: LabelKind, ids: string[]): string[] =>
            [...new Set(ids)].filter(id => !(id in names[kind]));
        try {
            if (drafts.some(d => d.properties.some(list => list.length))) await loadFacets();
            remember(
                'collections',
                await collectionsByIds(
                    missing(
                        'collections',
                        drafts.flatMap(d => d.collectionIds),
                    ),
                ),
            );
            remember(
                'brands',
                await brandsByIds(
                    missing(
                        'brands',
                        drafts.flatMap(d => d.manufacturerIds),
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

    return {
        names,
        facets,
        characteristicKeys,
        remember,
        rememberProducts,
        resolve,
        loadFacets,
        valueName,
    };
}
