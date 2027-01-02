<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import { formatDateTime } from '../../i18n/format';
import {
    SALES_PLAN_STATUS_VARIANT,
    type SalesPlanPart,
    type SalesPlanStatus,
} from '../../api/salesPlans';
import type { VersionKpi } from '../../api/salesPlanKpis';
import { useCurrency } from '../../composables/useCurrency';
import { kpiUnitSuffix } from '../../utils/salesPlanKpiAmount';
import { metricLabel } from '../../utils/salesPlanMetric';
import { PART_HINTS, lacksRight } from '../../utils/salesPlanSubmission';

const props = defineProps<{
    parts: SalesPlanPart[];
    kpis: VersionKpi[];
    failed: boolean;
    busy: boolean;
    errorKey?: string | null;
}>();
const emit = defineEmits<{ submit: [anchorLineId: string] }>();
const { t } = useI18n();
const { currencySymbol } = useCurrency();
function kpiText(part: SalesPlanPart): string {
    const kpi = props.kpis.find(k => k.code === part.metric);
    if (!kpi) return part.metric;
    const unit = kpiUnitSuffix(kpi, {
        currency: currencySymbol(),
        kg: t('salesPlanCount.kg'),
        partners: t('salesPlanCount.partners'),
        points: t('salesPlanCount.pointsUnit'),
    });
    return `${metricLabel(kpi.code, kpi.name)}, ${unit}`;
}
</script>

<template>
    <MvPanel v-if="failed || parts.length" :title="t('salesPlans.parts.title')">
        <MvNotice v-if="failed" variant="warning">{{ t('salesPlans.parts.loadFailed') }}</MvNotice>
        <MvNotice v-if="errorKey" variant="warning">{{ t(errorKey) }}</MvNotice>
        <ul class="sales-plan-parts">
            <li v-for="part in parts" :key="part.anchorLineId" class="sales-plan-parts__item">
                <span class="sales-plan-parts__name"
                    >{{ t(`salesPlans.lines.kind.${part.kind}`) }} {{ part.anchorName }}</span
                >
                <span class="sales-plan-parts__kpi">{{ kpiText(part) }}</span>
                <strong v-if="part.number">{{ part.number }}</strong>
                <MvStatusBadge
                    :variant="SALES_PLAN_STATUS_VARIANT[part.status as SalesPlanStatus]"
                    >{{ t(`salesPlans.status.${part.status}`) }}</MvStatusBadge
                >
                <span v-if="part.decidedAt" class="sales-plan-parts__date">{{
                    t('salesPlans.parts.decidedAt', { date: formatDateTime(part.decidedAt) })
                }}</span>
                <span v-else-if="part.submittedAt" class="sales-plan-parts__date">{{
                    t('salesPlans.parts.sentAt', { date: formatDateTime(part.submittedAt) })
                }}</span>
                <MvButton
                    v-if="part.canSubmit && part.status !== 'submitted'"
                    size="sm"
                    :disabled="busy"
                    @click="emit('submit', part.anchorLineId)"
                    >{{ t('salesPlans.parts.send') }}</MvButton
                >
                <template v-else-if="lacksRight(part)">
                    <MvButton size="sm" disabled>{{ t('salesPlans.parts.send') }}</MvButton>
                    <p class="sales-plan-parts__comment">
                        {{
                            t(
                                `salesPlans.parts.blocked.${
                                    part.blockedReason === 'KPI_NOT_APPROVABLE'
                                        ? 'KPI_NOT_APPROVABLE'
                                        : 'NOT_OWNER'
                                }`,
                            )
                        }}
                    </p>
                </template>
                <template
                    v-else-if="
                        part.status !== 'submitted' &&
                        part.blockedReason &&
                        PART_HINTS.includes(part.blockedReason)
                    "
                >
                    <MvButton size="sm" disabled>{{ t('salesPlans.parts.send') }}</MvButton>
                    <p class="sales-plan-parts__comment">
                        {{ t(`salesPlans.parts.blocked.${part.blockedReason}`) }}
                    </p>
                </template>
                <p v-if="part.returnComment" class="sales-plan-parts__comment">
                    {{ part.returnComment }}
                </p>
            </li>
        </ul>
    </MvPanel>
</template>

<style scoped>
.sales-plan-parts {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.sales-plan-parts__item {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    min-width: 0;
}
.sales-plan-parts__name {
    min-width: 0;
    overflow-wrap: anywhere;
}
.sales-plan-parts__kpi {
    color: var(--app-text-body2);
}
.sales-plan-parts__date {
    color: var(--app-text-grey);
    font-size: 12px;
}
.sales-plan-parts__comment {
    flex-basis: 100%;
    margin: 0;
    color: var(--app-text-body2);
    font-size: 13px;
    overflow-wrap: anywhere;
}
</style>
