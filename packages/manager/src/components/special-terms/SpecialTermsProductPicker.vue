<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { productsByIds, searchProducts, type RangeOption } from '../../api/territoryProduct';
import RangeSearchPicker from '../territories/RangeSearchPicker.vue';

const props = defineProps<{ modelValue: string[] }>();
defineEmits<{ 'update:modelValue': [value: string[]] }>();
const { t } = useI18n();
const names = ref<Record<string, string>>({});

async function search(term: string): Promise<RangeOption[]> {
    const found = await searchProducts(term);
    for (const p of found) names.value[p.id] = p.label;
    return found.map(p => ({ id: p.id, label: p.code ? `${p.label} (${p.code})` : p.label }));
}

// A saved draft or a renewal arrives with ids only.
watch(
    () => props.modelValue,
    async ids => {
        const unknown = ids.filter(id => !names.value[id]);
        if (!unknown.length) return;
        try {
            for (const p of await productsByIds(unknown)) names.value[p.id] = p.label;
        } catch (e) {
            console.warn('[special-terms] could not name the products:', e);
        }
    },
    { immediate: true },
);
</script>

<template>
    <RangeSearchPicker
        :model-value="modelValue"
        :names="names"
        :search="search"
        :placeholder="t('specialTerms.benefit.productsSearch')"
        @update:model-value="$emit('update:modelValue', $event)"
    />
</template>
