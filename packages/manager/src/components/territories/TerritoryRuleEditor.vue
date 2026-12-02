<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvNotice,
    MvPanel,
    MvSwitch,
} from '@mivend/ui-kit';
import { searchCollections, searchProducts } from '../../api/territoryProduct';
import {
    MAX_EXPLICIT_PRODUCTS,
    MIN_NAME_PART,
    draftIssue,
    type RuleDraft,
} from '../../api/territoryProductRules';
import type { RangeLabels } from '../../composables/useRangeLabels';
import RangeSearchPicker from './RangeSearchPicker.vue';
import TerritoryRulePropertyRow from './TerritoryRulePropertyRow.vue';

const props = defineProps<{
    draft: RuleDraft;
    labels: RangeLabels;
    validFrom: string;
    index: number;
}>();
const emit = defineEmits<{ 'update:draft': [value: RuleDraft]; remove: [] }>();
const { t } = useI18n();

const patch = (change: Partial<RuleDraft>): void =>
    emit('update:draft', { ...props.draft, ...change });
const issue = computed(() => draftIssue(props.draft, props.validFrom));

const searchBrands = async (term: string): Promise<Array<{ id: string; label: string }>> => {
    const products = await searchProducts(term);
    props.labels.rememberProducts(products);
    const seen = new Map(
        products.flatMap(p => (p.manufacturer ? [[p.manufacturer.id, p.manufacturer]] : [])),
    );
    return [...seen.values()];
};
const searchProductOptions = async (
    term: string,
): Promise<Array<{ id: string; label: string }>> => {
    const products = await searchProducts(term);
    props.labels.rememberProducts(products);
    return products.map(p => ({ id: p.id, label: p.code ? `${p.label} (${p.code})` : p.label }));
};
const setProperty = (at: number, values: string[]): void =>
    patch({ properties: props.draft.properties.map((v, i) => (i === at ? values : v)) });
</script>

<template>
    <MvPanel>
        <div class="rule-editor">
            <div class="rule-editor__head">
                <h3 class="rule-editor__title">
                    {{ t('territoryProduct.range.ruleTitle', { n: index + 1 }) }}
                </h3>
                <MvSwitch
                    :model-value="draft.exclude"
                    :label="t('territoryProduct.range.exclude')"
                    @update:model-value="patch({ exclude: $event })"
                />
                <MvButton variant="secondary" size="sm" @click="emit('remove')">{{
                    t('territoryProduct.range.removeRule')
                }}</MvButton>
            </div>
            <MvFormField :label="t('territoryProduct.range.groups')">
                <RangeSearchPicker
                    :model-value="draft.collectionIds"
                    :names="labels.names.collections"
                    :search="searchCollections"
                    :placeholder="t('territoryProduct.range.groupsSearch')"
                    @update:model-value="patch({ collectionIds: $event })"
                    @found="labels.remember('collections', $event)"
                />
            </MvFormField>
            <MvFormField :label="t('territoryProduct.range.brands')">
                <RangeSearchPicker
                    :model-value="draft.manufacturerIds"
                    :names="labels.names.brands"
                    :search="searchBrands"
                    :placeholder="t('territoryProduct.range.brandsSearch')"
                    @update:model-value="patch({ manufacturerIds: $event })"
                    @found="labels.remember('brands', $event)"
                />
            </MvFormField>
            <MvFormField :label="t('territoryProduct.range.properties')">
                <div class="rule-editor__properties">
                    <TerritoryRulePropertyRow
                        v-for="(values, at) in draft.properties"
                        :key="at"
                        :values="values"
                        :facets="labels.facets.value"
                        @update:values="setProperty(at, $event)"
                        @remove="patch({ properties: draft.properties.filter((_, i) => i !== at) })"
                    />
                    <MvButton
                        variant="secondary"
                        size="sm"
                        @click="patch({ properties: [...draft.properties, []] })"
                        >{{ t('territoryProduct.range.property.add') }}</MvButton
                    >
                </div>
            </MvFormField>
            <MvFormField
                :label="t('territoryProduct.range.namePart')"
                :error="
                    issue === 'namePartShort'
                        ? t('territoryProduct.range.namePartShort', { n: MIN_NAME_PART })
                        : undefined
                "
            >
                <MvInput
                    :model-value="draft.namePart"
                    @update:model-value="patch({ namePart: String($event) })"
                />
            </MvFormField>
            <MvFormField :label="t('territoryProduct.range.products')">
                <RangeSearchPicker
                    :model-value="draft.productIds"
                    :names="labels.names.products"
                    :search="searchProductOptions"
                    :placeholder="t('territoryProduct.range.productsSearch')"
                    @update:model-value="patch({ productIds: $event })"
                    @found="labels.remember('products', $event)"
                />
            </MvFormField>
            <MvNotice v-if="issue === 'tooManyProducts'" variant="warning">{{
                t('territoryProduct.range.tooManyProducts', { n: MAX_EXPLICIT_PRODUCTS })
            }}</MvNotice>
            <MvFormField
                :label="t('territoryProduct.range.validTo')"
                :error="
                    issue === 'periodInvalid'
                        ? t('territoryProduct.range.periodInvalid')
                        : undefined
                "
            >
                <MvDateField
                    :model-value="draft.validTo"
                    @update:model-value="patch({ validTo: $event })"
                />
            </MvFormField>
            <MvNotice v-if="issue === 'empty'" variant="info">{{
                t('territoryProduct.range.empty')
            }}</MvNotice>
        </div>
    </MvPanel>
</template>

<style scoped>
.rule-editor {
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 640px;
}

.rule-editor__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.rule-editor__title {
    margin: 0;
    font-size: 16px;
    margin-inline-end: auto;
}

.rule-editor__properties {
    display: flex;
    flex-direction: column;
    gap: 12px;
}
</style>
