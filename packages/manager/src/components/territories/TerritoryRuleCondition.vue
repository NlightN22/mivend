<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvInput } from '@mivend/ui-kit';
import {
    searchBrands,
    searchCollections,
    searchProducts,
    type RangeOption,
} from '../../api/territoryProduct';
import { MIN_NAME_PART, type ConditionKind, type RuleDraft } from '../../api/territoryProductRules';
import type { RangeLabels } from '../../composables/useRangeLabels';
import RangeSearchPicker from './RangeSearchPicker.vue';
import TerritoryRuleCharacteristics from './TerritoryRuleCharacteristics.vue';
import FacetValuePicker from '../pickers/FacetValuePicker.vue';

const props = defineProps<{ kind: ConditionKind; draft: RuleDraft; labels: RangeLabels }>();
const emit = defineEmits<{ patch: [change: Partial<RuleDraft>]; remove: [] }>();
const { t } = useI18n();

const productOptions = async (term: string): Promise<RangeOption[]> => {
    const products = await searchProducts(term);
    props.labels.rememberProducts(products);
    return products.map(p => ({ id: p.id, label: p.code ? `${p.label} (${p.code})` : p.label }));
};
// Each row keeps its own key: removing one must not hand its picker state to the next.
let nextRowKey = props.draft.properties.length;
const rowKeys = props.draft.properties.map((_, i) => i);
const keyOfRow = (at: number): number => (rowKeys[at] ??= nextRowKey++);
function removeProperty(at: number): void {
    rowKeys.splice(at, 1);
    emit('patch', { properties: props.draft.properties.filter((_, i) => i !== at) });
}
const setProperty = (at: number, values: string[]): void =>
    emit('patch', { properties: props.draft.properties.map((v, i) => (i === at ? values : v)) });
const namePartShort = (): boolean =>
    props.draft.namePart.trim() !== '' && props.draft.namePart.trim().length < MIN_NAME_PART;
</script>

<template>
    <div class="rule-condition">
        <div class="rule-condition__head">
            <span class="rule-condition__kind">{{
                t(`territoryProduct.range.kinds.${kind}`)
            }}</span>
            <button
                type="button"
                class="rule-condition__remove"
                :aria-label="t('territoryProduct.range.removeCondition')"
                :title="t('territoryProduct.range.removeCondition')"
                @click="emit('remove')"
            >
                ×
            </button>
        </div>
        <RangeSearchPicker
            v-if="kind === 'groups'"
            :model-value="draft.collectionIds"
            :names="labels.names.collections"
            :search="searchCollections"
            :placeholder="t('territoryProduct.range.groupsSearch')"
            @update:model-value="emit('patch', { collectionIds: $event })"
            @found="labels.remember('collections', $event)"
        />
        <RangeSearchPicker
            v-else-if="kind === 'brands'"
            :model-value="draft.manufacturerIds"
            :names="labels.names.brands"
            :search="searchBrands"
            :placeholder="t('territoryProduct.range.brandsSearch')"
            @update:model-value="emit('patch', { manufacturerIds: $event })"
            @found="labels.remember('brands', $event)"
        />
        <RangeSearchPicker
            v-else-if="kind === 'products'"
            :model-value="draft.productIds"
            :names="labels.names.products"
            :search="productOptions"
            :placeholder="t('territoryProduct.range.productsSearch')"
            @update:model-value="emit('patch', { productIds: $event })"
            @found="labels.remember('products', $event)"
        />
        <div v-else-if="kind === 'properties'" class="rule-condition__properties">
            <FacetValuePicker
                v-for="(values, at) in draft.properties"
                :key="keyOfRow(at)"
                :model-value="values"
                :names="labels.names.properties"
                :initial-facet="labels.facetOf(values)"
                @update:model-value="setProperty(at, $event)"
                @found="labels.rememberFacetValues($event)"
                @remove="removeProperty(at)"
            />
            <MvButton
                variant="secondary"
                size="sm"
                @click="emit('patch', { properties: [...draft.properties, []] })"
                >{{ t('territoryProduct.range.property.add') }}</MvButton
            >
        </div>
        <TerritoryRuleCharacteristics
            v-else-if="kind === 'characteristics'"
            :entries="draft.characteristics"
            :keys="labels.characteristicKeys.value"
            @update:entries="emit('patch', { characteristics: $event })"
        />
        <template v-else>
            <MvInput
                :model-value="draft.namePart"
                @update:model-value="emit('patch', { namePart: String($event) })"
            />
            <p v-if="namePartShort()" class="rule-condition__error">
                {{ t('territoryProduct.range.namePartShort', { n: MIN_NAME_PART }) }}
            </p>
        </template>
    </div>
</template>

<style scoped>
.rule-condition {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
}

.rule-condition__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.rule-condition__kind {
    font-size: 12px;
    color: var(--app-text-grey);
}

.rule-condition__remove {
    border: none;
    background: transparent;
    cursor: pointer;
    color: var(--app-text-grey);
    font-size: 16px;
}

.rule-condition__properties {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.rule-condition__error {
    margin: 0;
    font-size: 12px;
    color: var(--el-color-danger);
}
</style>
