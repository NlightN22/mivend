<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { ManagerPerformanceRow } from '../../api/managerPerformance';
import { useCurrency } from '../../composables/useCurrency';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { formatKilograms, formatPercent } from '../../i18n/format';
import { planAttainment, periodEnded } from '../../utils/salesPlanAttainment';
import { WEIGHT_UNIT } from '../../utils/salesPlanWeight';

const props = defineProps<{
    rows: ManagerPerformanceRow[];
    failed: boolean;
    kind: 'plan' | 'brands';
}>();
const { t } = useI18n();
const { formatMinor } = useCurrency();
const shown = computed(() =>
    props.rows.filter(row =>
        props.kind === 'brands' ? row.brands.length > 0 : row.brands.length === 0,
    ),
);
const amount = (row: ManagerPerformanceRow, value: number | null): string => {
    if (value === null) return '—';
    return row.unit === WEIGHT_UNIT ? formatKilograms(value / 1000) : formatMinor(value);
};
const attained = (row: ManagerPerformanceRow) =>
    planAttainment(row.plan, row.fact, periodEnded(row.periodEnd));
</script>

<template>
    <MvPanel class="manager-panel">
        <h2 class="manager-panel__title">{{ t(`managerCard.${kind}.title`) }}</h2>
        <MvNotice v-if="failed" variant="warning">{{ t('managerCard.planFact.failed') }}</MvNotice>
        <p v-else-if="!shown.length" class="manager-panel__empty">
            {{ t(`managerCard.${kind}.empty`) }}
        </p>
        <ul v-else class="manager-panel__list">
            <li v-for="row in shown" :key="row.lineId" class="plan-fact__row">
                <span class="plan-fact__name">
                    {{ row.name }}
                    <small v-if="row.brands.length">{{ row.brands.join(', ') }}</small>
                    <small>{{ row.planNumber }}</small>
                </span>
                <span class="plan-fact__figure">
                    <span class="manager-panel__label">{{ t('managerCard.planFact.plan') }}</span>
                    {{ amount(row, row.plan) }}
                </span>
                <span class="plan-fact__figure">
                    <span class="manager-panel__label">{{ t('managerCard.planFact.fact') }}</span>
                    {{ amount(row, row.fact) }}
                </span>
                <span v-if="attained(row)" class="plan-fact__figure">
                    {{ formatPercent(attained(row)!.percent) }}%
                    <MvStatusBadge
                        v-if="attained(row)!.verdict"
                        :variant="attained(row)!.verdict === 'fulfilled' ? 'success' : 'warning'"
                        >{{ t(`salesPlans.fact.${attained(row)!.verdict}`) }}</MvStatusBadge
                    >
                </span>
                <span v-else class="manager-panel__label">{{
                    row.unavailableReason
                        ? t(factReasonKey(row.unavailableReason))
                        : t('managerCard.planFact.unavailable')
                }}</span>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.plan-fact__row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
    align-items: baseline;
}
.plan-fact__name {
    display: flex;
    flex-direction: column;
    min-width: 160px;
    flex: 1;
}
.plan-fact__name small {
    color: var(--app-text-grey);
    font-size: 12px;
}
.plan-fact__figure {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-weight: 600;
}
</style>
