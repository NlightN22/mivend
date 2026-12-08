<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvSelect, MvSkeleton } from '@mivend/ui-kit';
import {
    COUNT_SPLIT_CHOICES,
    type CountSplitBy,
    type CountSplitRow,
} from '../../api/salesPlanCountSplit';
import { useCountSplit } from '../../composables/useCountSplit';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { formatCount } from '../../utils/salesPlanCount';

const props = defineProps<{
    planId: string;
    lineId: string;
    kpiCode: string;
    month: string;
}>();

const { t } = useI18n();
const split = useCountSplit(() => ({
    planId: props.planId,
    lineId: props.lineId,
    kpiCode: props.kpiCode,
    month: props.month,
}));

const options = computed(() => [
    { value: '', label: t('salesPlanCount.split.none') },
    ...COUNT_SPLIT_CHOICES.map(by => ({ value: by, label: t(`salesPlanCount.split.by.${by}`) })),
]);
const choice = computed({
    get: () => split.by.value ?? '',
    set: value => (split.by.value = value === '' ? null : (value as CountSplitBy)),
});
const label = (row: CountSplitRow): string =>
    row.valueId === null ? t(`salesPlanCount.split.missing.${split.by.value}`) : row.name;
</script>

<template>
    <div class="sales-plan-count-split">
        <label class="sales-plan-count-split__choice">
            <span>{{ t('salesPlanCount.split.label') }}</span>
            <MvSelect v-model="choice" :options="options" />
        </label>
        <MvSkeleton v-if="split.loading.value" />
        <p v-else-if="split.failed.value">{{ t('salesPlanCount.split.failed') }}</p>
        <p v-else-if="split.result.value?.unavailableReason">
            {{ t(factReasonKey(split.result.value.unavailableReason)) }}
        </p>
        <p v-else-if="split.result.value && split.result.value.rows.length === 0">
            {{ t('salesPlanCount.split.empty') }}
        </p>
        <table v-else-if="split.result.value" class="sales-plan-count-split__table">
            <thead>
                <tr>
                    <th>{{ t(`salesPlanCount.split.by.${split.by.value}`) }}</th>
                    <th>{{ t('salesPlanCount.split.customers') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in split.result.value.rows" :key="row.valueId ?? ''">
                    <td>{{ label(row) }}</td>
                    <td>{{ formatCount(row.activeUnits) }}</td>
                </tr>
            </tbody>
        </table>
        <p v-if="split.result.value && !split.result.value.unavailableReason" class="note">
            {{ t('salesPlanCount.split.overlap') }}
        </p>
    </div>
</template>

<style scoped>
.sales-plan-count-split {
    margin-top: 6px;
}
.sales-plan-count-split__choice {
    display: flex;
    align-items: center;
    gap: 8px;
}
.sales-plan-count-split__table {
    margin-top: 6px;
    border-collapse: collapse;
}
.sales-plan-count-split__table th,
.sales-plan-count-split__table td {
    padding: 2px 12px 2px 0;
    text-align: left;
}
.note {
    margin: 4px 0 0;
}
</style>
