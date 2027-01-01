<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { CompanyGap, CompanyGapKpi } from '../../api/salesPlanGap';
import { useCurrency } from '../../composables/useCurrency';
import { metricLabel } from '../../utils/salesPlanMetric';
import { formatKilograms } from '../../i18n/format';
import { COUNT_UNIT, formatCount } from '../../utils/salesPlanCount';
import { WEIGHT_UNIT } from '../../utils/salesPlanWeight';

defineProps<{ gap: CompanyGap }>();
const { t } = useI18n();
const { formatMinor } = useCurrency();
const amount = (kpi: CompanyGapKpi, value: number | null): string => {
    if (value === null) return '—';
    if (kpi.unit === COUNT_UNIT) return formatCount(value);
    return kpi.unit === WEIGHT_UNIT ? formatKilograms(value / 1000) : formatMinor(value);
};
</script>

<template>
    <MvPanel :title="t('planTotals.gap.title')">
        <p class="plan-gap__hint">{{ t('planTotals.gap.hint') }}</p>
        <MvNotice v-if="!gap.companyPlanNumber" variant="info">{{
            t('planTotals.gap.noCompanyPlan')
        }}</MvNotice>
        <section v-for="kpi in gap.kpis" :key="kpi.metric" class="plan-gap__kpi">
            <h3 class="plan-gap__kpi-title">
                {{ metricLabel(kpi.metric, kpi.metricName) }}
                <span class="plan-gap__number">{{ gap.companyPlanNumber }}</span>
            </h3>
            <dl class="plan-gap__sums">
                <div>
                    <dt>{{ t('planTotals.gap.company') }}</dt>
                    <dd>{{ amount(kpi, kpi.companyAmount) }}</dd>
                </div>
                <div>
                    <dt>{{ t('planTotals.gap.departments') }}</dt>
                    <dd>{{ amount(kpi, kpi.departmentsAmount) }}</dd>
                </div>
                <div>
                    <dt>{{ t('planTotals.gap.assignedToHeads') }}</dt>
                    <dd>{{ amount(kpi, Number(kpi.assignedToHeads)) }}</dd>
                </div>
                <div>
                    <dt>{{ t('planTotals.gap.notAssigned') }}</dt>
                    <dd>{{ amount(kpi, Number(kpi.notAssigned)) }}</dd>
                </div>
                <div>
                    <dt>
                        {{ kpi.gap < 0 ? t('planTotals.gap.surplus') : t('planTotals.gap.left') }}
                    </dt>
                    <dd>
                        <MvStatusBadge :variant="kpi.gap === 0 ? 'success' : 'warning'">{{
                            amount(kpi, Math.abs(kpi.gap))
                        }}</MvStatusBadge>
                    </dd>
                </div>
            </dl>
            <ul class="plan-gap__rows">
                <li v-for="row in kpi.departments" :key="row.planId" class="plan-gap__row">
                    <span class="plan-gap__name">{{ row.departmentName }}</span>
                    <span class="plan-gap__number">{{ row.number }}</span>
                    <strong>{{ amount(kpi, row.amount) }}</strong>
                    <MvStatusBadge :variant="row.state === 'counted' ? 'success' : 'neutral'">{{
                        t(`planTotals.gap.state.${row.state}`)
                    }}</MvStatusBadge>
                </li>
            </ul>
            <p v-if="!kpi.departments.length" class="plan-gap__hint">
                {{ t('planTotals.gap.noDepartments') }}
            </p>
        </section>
    </MvPanel>
</template>

<style scoped>
.plan-gap__hint {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
.plan-gap__kpi {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 12px;
}
.plan-gap__kpi-title {
    margin: 0;
    font-size: 16px;
}
.plan-gap__number {
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: normal;
}
.plan-gap__sums {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin: 0;
}
.plan-gap__sums dt {
    color: var(--app-text-grey);
    font-size: 12px;
}
.plan-gap__sums dd {
    margin: 0;
    font-weight: 600;
}
.plan-gap__rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
}
.plan-gap__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    min-width: 0;
}
.plan-gap__name {
    min-width: 0;
    overflow-wrap: anywhere;
}
</style>
