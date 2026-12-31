<script setup lang="ts">
import { onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvProgressBar, MvSkeleton } from '@mivend/ui-kit';
import { useCycleWindowProgress } from '../../composables/useCycleWindowProgress';
import { useCurrency } from '../../composables/useCurrency';
import { formatMonth } from '../../utils/salesMonths';

const props = defineProps<{ windowId: string }>();
const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const progress = useCycleWindowProgress(props.windowId);
onMounted(() => void progress.load());
const money = (value: number | null): string =>
    value === null ? t('cycleWindows.progress.noData') : formatMinorExact(value);
</script>

<template>
    <MvNotice v-if="progress.failed.value" variant="warning">{{
        t('cycleWindows.progress.failed')
    }}</MvNotice>
    <MvSkeleton v-else-if="!progress.data.value" />
    <table v-else class="cycle-progress" data-testid="cycle-progress">
        <thead>
            <tr>
                <th>{{ t('cycleWindows.progress.month') }}</th>
                <th>{{ t('cycleWindows.progress.plan') }}</th>
                <th>{{ t('cycleWindows.progress.fact') }}</th>
                <th>{{ t('cycleWindows.progress.cumulativePlan') }}</th>
                <th>{{ t('cycleWindows.progress.cumulativeFact') }}</th>
                <th>{{ t('cycleWindows.progress.done') }}</th>
            </tr>
        </thead>
        <tbody>
            <tr v-for="row in progress.rows.value" :key="row.month">
                <td>{{ formatMonth(row.month) }}</td>
                <td>{{ money(row.plan) }}</td>
                <td>{{ money(row.fact) }}</td>
                <td>{{ money(row.cumulativePlan) }}</td>
                <td>{{ money(row.cumulativeFact) }}</td>
                <td>
                    <MvProgressBar
                        v-if="row.cumulativeFact !== null"
                        :value="row.cumulativeFact"
                        :max="Number(progress.data.value.target)"
                    />
                    <template v-else>{{ t('cycleWindows.progress.noData') }}</template>
                </td>
            </tr>
        </tbody>
    </table>
</template>

<style scoped>
.cycle-progress {
    width: 100%;
    border-collapse: collapse;
}
.cycle-progress th,
.cycle-progress td {
    padding: var(--space-1) var(--space-2);
    text-align: end;
}
.cycle-progress th:first-child,
.cycle-progress td:first-child {
    text-align: start;
}
</style>
