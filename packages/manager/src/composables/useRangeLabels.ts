import { reactive, ref, type Ref } from 'vue';
import {
    brandsByIds,
    collectionsByIds,
    fetchCharacteristicKeys,
    facetValuesByIds,
    productsByIds,
    type CharacteristicKey,
    type RangeFacetValue,
    type RangeOption,
    type RangeProduct,
} from '../api/territoryProduct';
import type { RuleDraft } from '../api/territoryProductRules';

export type LabelKind = 'collections' | 'brands' | 'products' | 'properties';

export interface RangeLabels {
    names: Record<LabelKind, Record<string, string>>;
    characteristicKeys: Ref<CharacteristicKey[]>;
    remember: (kind: LabelKind, options: RangeOption[]) => void;
    rememberProducts: (products: RangeProduct[]) => void;
    resolve: (drafts: RuleDraft[]) => Promise<void>;
    rememberFacetValues: (values: RangeFacetValue[]) => void;
    facetOf: (valueIds: string[]) => RangeOption | null;
    valueName: (valueId: string) => string;
}

// Names of the ids kept in rules, read once per id and remembered.
export function useRangeLabels(): RangeLabels {
    const names = reactive<Record<LabelKind, Record<string, string>>>({
        collections: {},
        brands: {},
        products: {},
        properties: {},
    });
    const facetNames = reactive<Record<string, RangeOption>>({});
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

    const rememberFacetValues = (values: RangeFacetValue[]): void => {
        for (const v of values) {
            names.properties[v.id] = v.label;
            facetNames[v.id] = { id: v.facetId, label: v.facetName };
        }
    };
    const facetOf = (valueIds: string[]): RangeOption | null =>
        valueIds.map(id => facetNames[id]).find(Boolean) ?? null;

    async function resolve(drafts: RuleDraft[]): Promise<void> {
        void loadCharacteristicKeys();
        const missing = (kind: LabelKind, ids: string[]): string[] =>
            [...new Set(ids)].filter(id => !(id in names[kind]));
        // Its own attempt: a failure here must not cost the other names.
        try {
            rememberFacetValues(
                await facetValuesByIds(
                    missing(
                        'properties',
                        drafts.flatMap(d => d.properties.flat()),
                    ),
                ),
            );
        } catch (e) {
            console.warn('[territories] could not resolve the property values:', e);
        }
        try {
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
        const value = names.properties[valueId];
        return value ? `${facetNames[valueId]?.label ?? ''}: ${value}` : `#${valueId}`;
    }

    return {
        names,
        characteristicKeys,
        remember,
        rememberProducts,
        resolve,
        rememberFacetValues,
        facetOf,
        valueName,
    };
}
