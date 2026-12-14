<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField } from '@mivend/ui-kit';
import type { SettingsScopeSlice } from '../../api/commercialSettings';
import { newRow, withSimpleValues, type DraftRow } from '../../utils/scopeDraft';
import { SIMPLE_SLICES, type ScopeSubject } from '../../utils/scopeSlices';
import ScopeValueInput from './ScopeValueInput.vue';

const props = defineProps<{
    rows: DraftRow[];
    subject: ScopeSubject;
    slices: SettingsScopeSlice[];
}>();
const emit = defineEmits<{ 'update:rows': [rows: DraftRow[]] }>();
const { t } = useI18n();

const keys = computed(() =>
    SIMPLE_SLICES[props.subject].filter(key => props.slices.some(s => s.key === key)),
);
const rowOf = (key: string): DraftRow =>
    props.rows.find(r => r.sliceKey === key) ?? newRow(key, 'in');
</script>

<template>
    <div class="scope-simple">
        <MvFormField v-for="key in keys" :key="key" :label="t(`settingsCommercial.slice.${key}`)">
            <ScopeValueInput
                :row="rowOf(key)"
                @update:row="emit('update:rows', withSimpleValues(rows, key, $event.values))"
            />
        </MvFormField>
    </div>
</template>

<style scoped>
.scope-simple {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
    align-items: start;
}
</style>
