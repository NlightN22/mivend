<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { useI18n } from 'vue-i18n';
import { MvButton, MvErrorState, MvNotice, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { useCurrency } from '../../composables/useCurrency';
import type { VersionKpi } from '../../api/salesPlanKpis';
import { formatCount, isCountKpi } from '../../utils/salesPlanCount';
import { formatKilograms, isWeightKpi } from '../../utils/salesPlanWeight';
import type { SalesPlanDiffRow } from '../../api/salesPlans';

const props = defineProps<{
    rows: SalesPlanDiffRow[];
    loading: boolean;
    failed: boolean;
    kpis: VersionKpi[];
}>();
const emit = defineEmits<{ close: []; retry: [] }>();

const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const shown = (row: SalesPlanDiffRow, value: number | null): string => {
    if (value === null) return '—';
    const kpi = props.kpis.find(k => k.code === row.metric);
    if (isWeightKpi(kpi)) return formatKilograms(Number(value));
    return isCountKpi(kpi) ? formatCount(Number(value)) : formatMinorExact(Number(value));
};
const delta = (row: SalesPlanDiffRow): string =>
    shown(
        row,
        (row.after === null ? 0 : Number(row.after)) -
            (row.before === null ? 0 : Number(row.before)),
    );
</script>

<template>
    <MvPanel :title="t('salesPlans.diff.title')">
        <template #header-actions>
            <MvButton variant="ghost" size="sm" @click="emit('close')">{{
                t('salesPlans.diff.close')
            }}</MvButton>
        </template>
        <MvErrorState
            :retry-label="t('common.retry')"
            v-if="failed"
            :title="t('salesPlans.diff.loadFailedTitle')"
            :message="t('salesPlans.diff.loadFailedMessage')"
            @retry="emit('retry')"
        />
        <MvSkeleton v-else-if="loading" />
        <MvNotice v-else-if="!rows.length" variant="info">{{ t('salesPlans.diff.same') }}</MvNotice>
        <div v-else class="sales-plan-diff__scroll">
            <table class="sales-plan-diff">
                <thead>
                    <tr>
                        <th>{{ t('salesPlans.diff.line') }}</th>
                        <th class="sales-plan-diff__num">{{ t('salesPlans.diff.before') }}</th>
                        <th class="sales-plan-diff__num">{{ t('salesPlans.diff.after') }}</th>
                        <th class="sales-plan-diff__num">{{ t('salesPlans.diff.change') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="row in rows" :key="row.lineId">
                        <td>
                            {{ t(`salesPlans.lines.kind.${row.kind}`) }} {{ subjectLabel(row) }} ·
                            {{ row.metric }}
                        </td>
                        <td class="sales-plan-diff__num">{{ shown(row, row.before) }}</td>
                        <td class="sales-plan-diff__num">{{ shown(row, row.after) }}</td>
                        <td class="sales-plan-diff__num">{{ delta(row) }}</td>
                    </tr>
                </tbody>
            </table>
        </div>
    </MvPanel>
</template>

<style scoped>
.sales-plan-diff__scroll {
    overflow-x: auto;
}
.sales-plan-diff {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    color: var(--app-text-body2);
}
.sales-plan-diff th {
    padding: 8px 10px;
    text-align: left;
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 600;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-diff td {
    padding: 8px 10px;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-diff__num {
    text-align: right !important;
    white-space: nowrap;
}
</style>
