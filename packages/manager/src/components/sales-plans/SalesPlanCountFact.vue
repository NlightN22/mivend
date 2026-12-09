<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { SalesPlanFactMonth } from '../../api/salesPlans';
import { monthLabel } from '../../utils/totalPeriodLabel';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { formatCount, plannedCoverage } from '../../utils/salesPlanCount';
import SalesPlanCountSplit from './SalesPlanCountSplit.vue';

const props = defineProps<{
    planId: string;
    lineId: string;
    kpiCode: string;
    month: string | null;
    base: number | null;
    points?: boolean;
    fact: number | null;
    months: SalesPlanFactMonth[] | null;
}>();

const { t } = useI18n();
// Counts are never summed: the month figures are listed apart, the headline is the latest started month.
const coverage = computed(() =>
    props.fact === null ? null : plannedCoverage(props.fact, props.base),
);
const series = computed(() => (props.months && props.months.length > 1 ? props.months : []));
</script>

<template>
    <div class="sales-plan-count-fact">
        <span v-if="month && base !== null">
            {{ t('salesPlanCount.fact.month', { month: monthLabel(month) }) }},
            {{
                t(points ? 'salesPlanCount.fact.pointsBase' : 'salesPlanCount.fact.base', {
                    base: formatCount(base),
                })
            }}
            <template v-if="coverage">
                ·
                {{ t('salesPlanCount.fact.coverage', { value: coverage }) }}
            </template>
        </span>
        <ul v-if="series.length" :aria-label="t('salesPlanCount.fact.series')">
            <li v-for="item in series" :key="item.month">
                {{ monthLabel(item.month) }}:
                {{
                    item.fact === null
                        ? t(factReasonKey(item.unavailableReason))
                        : `${formatCount(item.fact)} / ${formatCount(item.base ?? 0)}`
                }}
            </li>
        </ul>
        <SalesPlanCountSplit
            v-if="month && fact !== null"
            :plan-id="planId"
            :line-id="lineId"
            :kpi-code="kpiCode"
            :month="month"
        />
    </div>
</template>

<style scoped>
.sales-plan-count-fact {
    font-size: 0.85em;
    color: var(--app-text-grey);
    white-space: normal;
}
ul {
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
}
</style>
