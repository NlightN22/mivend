<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvSelect } from '@mivend/ui-kit';
import type { CustomerTotalsPageState } from '../../composables/useCustomerTotalsPage';
import { metricLabel } from '../../utils/salesPlanMetric';
import { PERIOD_KINDS, periodValues, type PeriodKind } from '../../utils/totalPeriod';
import { periodLabel } from '../../utils/totalPeriodLabel';

const props = defineProps<{ state: CustomerTotalsPageState }>();
const s = props.state;
const { t } = useI18n();

const kinds = computed(() =>
    PERIOD_KINDS.map(value => ({ value, label: t(`planTotals.kind.${value}`) })),
);
const values = computed(() =>
    periodValues(s.kind.value, new Date()).map(value => ({
        value,
        label: periodLabel(s.kind.value, value),
    })),
);
const metrics = computed(() =>
    s.metrics.value.map(m => ({ value: m.code, label: metricLabel(m.code, m.name) })),
);
const bases = computed(() =>
    (['orders', 'sales'] as const).map(value => ({ value, label: t(`salesPlans.basis.${value}`) })),
);
</script>

<template>
    <div class="plan-totals-toolbar">
        <MvFormField :label="t('planTotals.filters.kind')">
            <MvSelect
                :model-value="s.kind.value"
                :options="kinds"
                :title="t('planTotals.filters.kind')"
                @update:model-value="s.kind.value = $event as PeriodKind"
            />
        </MvFormField>
        <MvFormField :label="t('planTotals.filters.period')">
            <MvSelect
                v-model="s.value.value"
                :options="values"
                :title="t('planTotals.filters.period')"
            />
        </MvFormField>
        <MvFormField :label="t('planTotals.filters.metric')">
            <MvSelect
                v-model="s.metric.value"
                :options="metrics"
                :title="t('planTotals.filters.metric')"
            />
        </MvFormField>
        <MvFormField :label="t('planTotals.filters.basis')">
            <MvSelect
                :model-value="s.basis.value"
                :options="bases"
                :title="t('planTotals.filters.basis')"
                @update:model-value="s.basis.value = $event as 'orders' | 'sales'"
            />
        </MvFormField>
    </div>
</template>

<style scoped>
.plan-totals-toolbar {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
    max-width: 880px;
}

@media (max-width: 800px) {
    .plan-totals-toolbar {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
