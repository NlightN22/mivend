<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvMultiSelect, MvSelect } from '@mivend/ui-kit';
import type { RangeFacet } from '../../api/territoryProduct';

const props = defineProps<{ values: string[]; facets: RangeFacet[] }>();
const emit = defineEmits<{ 'update:values': [value: string[]]; remove: [] }>();
const { t } = useI18n();

const initial = props.facets.find(f => f.values.some(v => props.values.includes(v.id)))?.id ?? '';
const facetId = ref(initial);
const facet = computed(() => props.facets.find(f => f.id === facetId.value));
const facetOptions = computed(() => [
    { value: '', label: t('territoryProduct.range.property.choose') },
    ...props.facets.map(f => ({ value: f.id, label: f.name })),
]);
const valueOptions = computed(() =>
    (facet.value?.values ?? []).map(v => ({ value: v.id, label: v.name })),
);

function pickFacet(id: string): void {
    facetId.value = id;
    emit('update:values', []);
}
</script>

<template>
    <div class="rule-property">
        <MvSelect
            :model-value="facetId"
            :options="facetOptions"
            :title="t('territoryProduct.range.property.label')"
            @update:model-value="pickFacet"
        />
        <MvMultiSelect
            v-if="facet"
            :model-value="values"
            :options="valueOptions"
            @update:model-value="emit('update:values', $event)"
        />
        <MvButton variant="secondary" size="sm" @click="emit('remove')">{{
            t('territoryProduct.range.property.remove')
        }}</MvButton>
    </div>
</template>

<style scoped>
.rule-property {
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
}
</style>
