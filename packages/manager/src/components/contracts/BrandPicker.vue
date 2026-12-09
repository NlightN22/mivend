<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { brandsByIds, searchBrands, type RangeOption } from '../../api/territoryProduct';
import RangeSearchPicker from '../territories/RangeSearchPicker.vue';

const props = defineProps<{ modelValue: string }>();
const emit = defineEmits<{ 'update:modelValue': [id: string] }>();
const { t } = useI18n();
const names = ref<Record<string, string>>({});

function remember(options: RangeOption[]): void {
    for (const o of options) names.value[o.id] = o.label;
}

onMounted(async () => {
    if (!props.modelValue) return;
    try {
        remember(await brandsByIds([props.modelValue]));
    } catch {
        names.value[props.modelValue] = props.modelValue;
    }
});
</script>

<template>
    <RangeSearchPicker
        :model-value="modelValue ? [modelValue] : []"
        :names="names"
        :search="searchBrands"
        :placeholder="t('contracts.form.brandSearch')"
        @found="remember"
        @update:model-value="ids => emit('update:modelValue', ids[ids.length - 1] ?? '')"
    />
</template>
