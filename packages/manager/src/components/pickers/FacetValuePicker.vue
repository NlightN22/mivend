<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvEntityActionButton, MvInput } from '@mivend/ui-kit';
import {
    searchFacets,
    searchFacetValues,
    type RangeFacetValue,
    type RangeOption,
} from '../../api/territoryProduct';
import { useDebouncedSearch } from '../../composables/useDebouncedSearch';
import RangeSearchPicker from '../territories/RangeSearchPicker.vue';

const props = defineProps<{
    modelValue: string[];
    names: Record<string, string>;
    initialFacet: RangeOption | null;
}>();
const emit = defineEmits<{
    'update:modelValue': [value: string[]];
    found: [values: RangeFacetValue[]];
    remove: [];
}>();
const { t } = useI18n();

const facet = ref<RangeOption | null>(props.initialFacet);
const lookup = useDebouncedSearch<RangeOption[]>(searchFacets, []);
const searchValues = computed(() => async (term: string): Promise<RangeOption[]> => {
    const found = await searchFacetValues(facet.value?.id ?? '', term);
    emit('found', found);
    return found;
});

function pick(option: RangeOption): void {
    facet.value = option;
    lookup.term.value = '';
}
function reset(): void {
    facet.value = null;
    emit('update:modelValue', []);
}
</script>

<template>
    <div class="facet-picker">
        <div class="facet-picker__head">
            <template v-if="facet">
                <strong class="facet-picker__facet">{{ facet.label }}</strong>
                <MvButton variant="secondary" size="sm" @click="reset">{{
                    t('territoryProduct.range.property.change')
                }}</MvButton>
            </template>
            <MvInput
                v-else
                v-model="lookup.term.value"
                :placeholder="t('territoryProduct.range.property.search')"
            />
            <MvEntityActionButton
                size="sm"
                action="remove"
                :label="t('territoryProduct.range.property.remove')"
                @click="emit('remove')"
            />
        </div>
        <ul v-if="!facet && lookup.results.value.length" class="facet-picker__results">
            <li v-for="item in lookup.results.value" :key="item.id">
                <button type="button" class="facet-picker__option" @click="pick(item)">
                    {{ item.label }}
                </button>
            </li>
        </ul>
        <p
            v-else-if="!facet && lookup.term.value.trim() && !lookup.loading.value"
            class="facet-picker__empty"
        >
            {{ t('territoryProduct.range.noResults') }}
        </p>
        <RangeSearchPicker
            v-if="facet"
            :model-value="modelValue"
            :names="names"
            :search="searchValues"
            :placeholder="t('territoryProduct.range.property.valueSearch')"
            @update:model-value="emit('update:modelValue', $event)"
        />
    </div>
</template>

<style scoped>
.facet-picker {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.facet-picker__head {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
}

.facet-picker__head > :first-child {
    flex: 1 1 180px;
    min-width: 0;
}

.facet-picker__results {
    list-style: none;
    margin: 0;
    padding: 4px;
    max-height: 200px;
    overflow-y: auto;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
}

.facet-picker__option {
    width: 100%;
    padding: 6px 8px;
    border: 0;
    background: transparent;
    color: var(--app-text);
    text-align: left;
    cursor: pointer;
}

.facet-picker__option:hover {
    background: var(--app-surface-hover, var(--el-fill-color-light));
}

.facet-picker__empty {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
