<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ScopeValue } from '../../utils/scopeDraft';
import type { ValueSearch } from '../../api/scopeValueSources';
import RangeSearchPicker from '../territories/RangeSearchPicker.vue';

const props = defineProps<{ modelValue: ScopeValue[]; search: ValueSearch; placeholder: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: ScopeValue[]] }>();
const { t } = useI18n();
const failed = ref(false);
const found = new Map<string, string>();

const names = computed(() => Object.fromEntries(props.modelValue.map(v => [v.id, v.label])));

async function lookup(term: string): Promise<ScopeValue[]> {
    try {
        const options = await props.search(term);
        failed.value = false;
        for (const option of options) found.set(option.id, option.label);
        return options;
    } catch (e) {
        console.warn('[scope-builder] could not search values:', e);
        failed.value = true;
        return [];
    }
}

const change = (ids: string[]): void =>
    emit(
        'update:modelValue',
        ids.map(id => ({ id, label: names.value[id] ?? found.get(id) ?? id })),
    );
</script>

<template>
    <div>
        <RangeSearchPicker
            :model-value="modelValue.map(v => v.id)"
            :names="names"
            :search="lookup"
            :placeholder="placeholder"
            @update:model-value="change"
        />
        <p v-if="failed" class="scope-picker__failed" role="alert">
            {{ t('scopeBuilder.searchFailed') }}
        </p>
    </div>
</template>

<style scoped>
.scope-picker__failed {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-color-danger);
}
</style>
