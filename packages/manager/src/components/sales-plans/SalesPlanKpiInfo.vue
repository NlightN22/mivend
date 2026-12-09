<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { useCurrency } from '../../composables/useCurrency';
import { metricLabel } from '../../utils/salesPlanMetric';
import type { VersionKpi } from '../../api/salesPlanKpis';

defineProps<{ kpi: VersionKpi }>();
const { t } = useI18n();
const { formatMinorExact } = useCurrency();
</script>

<template>
    <MvPanel :title="t('salesPlans.kpi.title', { name: metricLabel(kpi.code, kpi.name) })">
        <dl class="kpi-info">
            <div>
                <dt>{{ t('salesPlans.kpi.factSource') }}</dt>
                <dd>
                    {{
                        kpi.factSource
                            ? t(`salesKpis.kpis.factSource.${kpi.factSource}`)
                            : t('salesKpis.kpis.noFactSource')
                    }}
                </dd>
            </div>
            <div>
                <dt>{{ t('salesPlans.kpi.version') }}</dt>
                <dd>{{ kpi.definitionVersion }}</dd>
            </div>
            <template v-if="kpi.count">
                <div>
                    <dt>{{ t('salesPlanCount.params.countingUnit') }}</dt>
                    <dd>{{ t(`salesPlanCount.params.${kpi.count.countingUnit}`) }}</dd>
                </div>
                <div>
                    <dt>{{ t('salesPlanCount.params.window') }}</dt>
                    <dd>{{ t('salesPlanCount.params.calendarMonth') }}</dd>
                </div>
                <div>
                    <dt>{{ t('salesPlanCount.threshold.label') }}</dt>
                    <dd>
                        {{
                            kpi.count.thresholdAmount
                                ? formatMinorExact(Number(kpi.count.thresholdAmount))
                                : t('salesPlanCount.threshold.any')
                        }}
                    </dd>
                </div>
            </template>
            <div v-if="kpi.count?.countingUnit === 'delivery-point'" class="kpi-info__wide">
                <dt>{{ t('salesPlanCount.points.noteTitle') }}</dt>
                <dd>{{ t('salesPlanCount.points.note') }}</dd>
            </div>
            <div v-for="filter in kpi.filters" :key="`${filter.dimension}:${filter.setCode}`">
                <dt>{{ t(`salesKpis.dimension.${filter.dimension}`) }}</dt>
                <dd>
                    {{ filter.setName }}
                    <span class="kpi-info__count">{{
                        filter.dimension === 'product'
                            ? t('salesPlans.kpi.rules', { count: filter.ruleCount })
                            : t('salesPlans.kpi.members', { count: filter.memberCount })
                    }}</span>
                </dd>
            </div>
        </dl>
        <p v-if="!kpi.filters.length" class="kpi-info__none">{{ t('salesPlans.kpi.noFilters') }}</p>
    </MvPanel>
</template>

<style scoped>
.kpi-info {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 12px 24px;
    margin: 0;
}
.kpi-info dt {
    color: var(--app-text-grey);
    font-size: 12px;
}
.kpi-info dd {
    margin: 2px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
}
.kpi-info__wide {
    grid-column: 1 / -1;
}
.kpi-info__count {
    margin-left: 6px;
    color: var(--app-text-grey);
    font-size: 12px;
}
.kpi-info__none {
    margin: 12px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
