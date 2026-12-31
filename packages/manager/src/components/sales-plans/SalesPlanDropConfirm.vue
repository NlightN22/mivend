<script setup lang="ts">
import { subjectLabel } from '../../utils/salesPlanSubjectLabel';
import { useI18n } from 'vue-i18n';
import { MvButton, MvModal } from '@mivend/ui-kit';
import { useCurrency } from '../../composables/useCurrency';
import type { VersionKpi } from '../../api/salesPlanKpis';
import type { DroppedPlanLine, PendingDrop } from '../../composables/useCompositionRefresh';
import { metricLabel } from '../../utils/salesPlanMetric';
import { formatCount, isCountKpi } from '../../utils/salesPlanCount';
import { formatKilograms, isWeightKpi } from '../../utils/salesPlanWeight';

const props = defineProps<{ pending: PendingDrop; kpis: VersionKpi[]; busy: boolean }>();
const emit = defineEmits<{ confirm: []; close: [] }>();

const { t } = useI18n();
const { formatMinorExact } = useCurrency();

const metricName = (code: string): string =>
    metricLabel(code, props.kpis.find(kpi => kpi.code === code)?.name ?? code);

function amounts(line: DroppedPlanLine): string {
    const kpi = props.kpis.find(k => k.code === line.metric);
    const count = isCountKpi(kpi);
    const weight = isWeightKpi(kpi);
    return (['amount', 'targetAmount', 'proposalAmount'] as const)
        .filter(field => Number(line[field] ?? 0) !== 0)
        .map(field =>
            t(`salesPlans.composition.drop.${field}`, {
                value: weight
                    ? formatKilograms(Number(line[field]))
                    : count
                      ? formatCount(Number(line[field]))
                      : formatMinorExact(Number(line[field])),
            }),
        )
        .join(', ');
}
</script>

<template>
    <MvModal :title="t('salesPlans.composition.drop.title')" @close="emit('close')">
        <p class="sales-plan-drop__intro">{{ t('salesPlans.composition.drop.intro') }}</p>
        <ul class="sales-plan-drop__list">
            <li
                v-for="line in pending.lines"
                :key="`${line.metric}:${line.kind}:${line.subjectId}`"
            >
                <strong
                    >{{ t(`salesPlans.lines.kind.${line.kind}`) }} {{ subjectLabel(line) }}</strong
                >
                <span>{{ metricName(line.metric) }}: {{ amounts(line) }}</span>
            </li>
        </ul>
        <p v-if="pending.total > pending.lines.length" class="sales-plan-drop__intro">
            {{
                t('salesPlans.composition.drop.more', {
                    count: pending.total - pending.lines.length,
                })
            }}
        </p>
        <div class="sales-plan-drop__actions">
            <MvButton variant="secondary" @click="emit('close')">{{ t('common.cancel') }}</MvButton>
            <MvButton :disabled="busy" @click="emit('confirm')">{{
                t('salesPlans.composition.drop.confirm')
            }}</MvButton>
        </div>
    </MvModal>
</template>

<style scoped>
.sales-plan-drop__intro {
    margin: 0 0 12px;
    color: var(--app-text-body2);
    font-size: 14px;
}

.sales-plan-drop__list {
    max-height: 40vh;
    overflow-y: auto;
    margin: 0 0 12px;
    padding: 0;
    list-style: none;
    font-size: 14px;
}

.sales-plan-drop__list li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 0;
}

.sales-plan-drop__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
