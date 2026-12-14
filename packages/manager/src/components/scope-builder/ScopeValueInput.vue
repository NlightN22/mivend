<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInput, MvSelect } from '@mivend/ui-kit';
import { searchFor } from '../../api/scopeValueSources';
import { useScopeOptions } from '../../composables/useScopeOptions';
import type { DraftRow } from '../../utils/scopeDraft';
import { inputOf, isNumberInput, type SliceInput } from '../../utils/scopeSlices';
import RangeChips from '../territories/RangeChips.vue';
import ScopeValuePicker from './ScopeValuePicker.vue';

// The parent keys this component by slice, so the kind of input never changes under it.
const props = defineProps<{ row: DraftRow }>();
const emit = defineEmits<{ 'update:row': [row: DraftRow] }>();
const { t } = useI18n();

const input = inputOf(props.row.sliceKey) as SliceInput;
const search = searchFor(input);
const options = useScopeOptions(input);

const patch = (part: Partial<DraftRow>): void => emit('update:row', { ...props.row, ...part });
const addable = computed(() => [
    { value: '', label: t('scopeBuilder.value.add') },
    ...(options?.value ?? [])
        .filter(o => !props.row.values.some(v => v.id === o.id))
        .map(o => ({ value: o.id, label: o.label })),
]);
function add(id: string): void {
    const option = options?.value.find(o => o.id === id);
    if (option) patch({ values: [...props.row.values, option] });
}
const flags = computed(() => [
    { value: '', label: t('scopeBuilder.value.choose') },
    { value: 'true', label: t('scopeBuilder.value.yes') },
    { value: 'false', label: t('scopeBuilder.value.no') },
]);
</script>

<template>
    <div class="scope-value">
        <MvSelect
            v-if="input === 'boolean'"
            :model-value="row.flag"
            :options="flags"
            @update:model-value="patch({ flag: $event as DraftRow['flag'] })"
        />
        <MvInput
            v-else-if="input === 'text'"
            :model-value="row.text"
            :placeholder="t('scopeBuilder.value.text')"
            @update:model-value="patch({ text: String($event) })"
        />
        <div v-else-if="isNumberInput(input)" class="scope-value__range">
            <MvInput
                :model-value="row.from"
                inputmode="decimal"
                :placeholder="
                    row.operator === 'between'
                        ? t('scopeBuilder.value.from')
                        : t('scopeBuilder.value.amount')
                "
                @update:model-value="patch({ from: String($event) })"
            />
            <MvInput
                v-if="row.operator === 'between'"
                :model-value="row.to"
                inputmode="decimal"
                :placeholder="t('scopeBuilder.value.to')"
                @update:model-value="patch({ to: String($event) })"
            />
        </div>
        <ScopeValuePicker
            v-else-if="search"
            :model-value="row.values"
            :search="search"
            :placeholder="t(`scopeBuilder.search.${input}`)"
            @update:model-value="patch({ values: $event })"
        />
        <template v-else>
            <RangeChips
                :items="row.values"
                @remove="patch({ values: row.values.filter(v => v.id !== $event) })"
            />
            <MvSelect model-value="" :options="addable" @update:model-value="add" />
        </template>
    </div>
</template>

<style scoped>
.scope-value {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
}

.scope-value__range {
    display: flex;
    gap: 8px;
}

.scope-value__range > * {
    flex: 1;
    min-width: 0;
}
</style>
