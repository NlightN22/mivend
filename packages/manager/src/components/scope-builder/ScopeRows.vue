<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvEntityActionButton, MvSelect } from '@mivend/ui-kit';
import type { SettingsScopeSlice } from '../../api/commercialSettings';
import { newRow, type DraftRow } from '../../utils/scopeDraft';
import ScopeValueInput from './ScopeValueInput.vue';
import SliceHelp from './SliceHelp.vue';

const props = defineProps<{
    rows: DraftRow[];
    slices: SettingsScopeSlice[];
    addLabel: string;
}>();
const emit = defineEmits<{ 'update:rows': [rows: DraftRow[]] }>();
const { t } = useI18n();

const sliceOptions = computed(() =>
    props.slices.map(s => ({ value: s.key, label: t(`settingsCommercial.slice.${s.key}`) })),
);
const operatorsOf = (key: string): string[] =>
    props.slices.find(s => s.key === key)?.operators ?? [];
const operatorOptions = (key: string): { value: string; label: string }[] =>
    operatorsOf(key).map(o => ({ value: o, label: t(`settingsCommercial.operator.${o}`) }));

const set = (index: number, row: DraftRow): void =>
    emit(
        'update:rows',
        props.rows.map((r, i) => (i === index ? row : r)),
    );
const rowFor = (key: string): DraftRow => newRow(key, operatorsOf(key)[0] ?? '');
const add = (): void => {
    const first = props.slices[0];
    if (first) emit('update:rows', [...props.rows, rowFor(first.key)]);
};
const remove = (index: number): void =>
    emit(
        'update:rows',
        props.rows.filter((_, i) => i !== index),
    );
</script>

<template>
    <div class="scope-rows">
        <div v-for="(row, index) in rows" :key="index" class="scope-rows__row">
            <div class="scope-rows__slice">
                <MvSelect
                    class="scope-rows__slice-select"
                    :model-value="row.sliceKey"
                    :options="sliceOptions"
                    :title="t('scopeBuilder.attribute')"
                    @update:model-value="set(index, rowFor($event))"
                />
                <SliceHelp :slice="slices.find(s => s.key === row.sliceKey)" />
            </div>
            <MvSelect
                class="scope-rows__operator"
                :model-value="row.operator"
                :options="operatorOptions(row.sliceKey)"
                :title="t('scopeBuilder.operator')"
                @update:model-value="set(index, { ...row, operator: $event })"
            />
            <ScopeValueInput
                :key="row.sliceKey"
                class="scope-rows__value"
                :row="row"
                @update:row="set(index, $event)"
            />
            <MvEntityActionButton
                size="sm"
                action="remove"
                :label="t('scopeBuilder.removeCondition')"
                @click="remove(index)"
            />
        </div>
        <div>
            <MvButton
                variant="secondary"
                size="sm"
                native-type="button"
                :disabled="!slices.length"
                @click="add"
                >{{ addLabel }}</MvButton
            >
        </div>
    </div>
</template>

<style scoped>
.scope-rows {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.scope-rows__slice {
    display: flex;
    align-items: center;
    gap: 4px;
}

.scope-rows__slice-select {
    flex: 1 1 auto;
    min-width: 0;
}

.scope-rows__row {
    display: grid;
    grid-template-columns: minmax(0, 220px) minmax(0, 160px) minmax(0, 1fr) auto;
    gap: 8px;
    align-items: start;
}

@media (max-width: 800px) {
    .scope-rows__row {
        grid-template-columns: minmax(0, 1fr) auto;
    }

    .scope-rows__operator,
    .scope-rows__value {
        grid-column: 1 / -1;
    }
}
</style>
