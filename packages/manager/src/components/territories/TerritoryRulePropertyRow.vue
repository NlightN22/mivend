<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvSelect, MvEntityActionButton } from '@mivend/ui-kit';
import type { RangeFacet } from '../../api/territoryProduct';
import RangeChips from './RangeChips.vue';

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
const addOptions = computed(() => [
    { value: '', label: t('territoryProduct.range.property.addValue') },
    ...(facet.value?.values ?? [])
        .filter(v => !props.values.includes(v.id))
        .map(v => ({ value: v.id, label: v.name })),
]);
const chosen = computed(() =>
    props.values.map(id => ({
        id,
        label: facet.value?.values.find(v => v.id === id)?.name ?? `#${id}`,
    })),
);

function pickFacet(id: string): void {
    facetId.value = id;
    emit('update:values', []);
}
const addValue = (id: string): void => {
    if (id) emit('update:values', [...props.values, id]);
};
</script>

<template>
    <div class="rule-property">
        <div class="rule-property__pickers">
            <MvSelect
                :model-value="facetId"
                :options="facetOptions"
                :title="t('territoryProduct.range.property.label')"
                @update:model-value="pickFacet"
            />
            <MvSelect
                v-if="facet"
                model-value=""
                :options="addOptions"
                @update:model-value="addValue"
            />
            <MvEntityActionButton
                size="sm"
                @click="emit('remove')"
                action="remove"
                :label="t('territoryProduct.range.property.remove')"
            />
        </div>
        <RangeChips
            :items="chosen"
            @remove="
                emit(
                    'update:values',
                    values.filter(v => v !== $event),
                )
            "
        />
    </div>
</template>

<style scoped>
.rule-property {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.rule-property__pickers {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
}
</style>
