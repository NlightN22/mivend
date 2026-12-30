<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvErrorState,
    MvNotice,
    MvPanel,
    MvScrollFadeOverlay,
    MvSkeleton,
    useHorizontalScrollFade,
} from '@mivend/ui-kit';
import { formatDate, formatDateTime } from '../../i18n/format';
import SalesPlanFactRows from './SalesPlanFactRows.vue';
import { useSalesPlanFactDrill } from '../../composables/useSalesPlanFactDrill';
import { useSalesPlanFact } from '../../composables/useSalesPlanFact';
import type { SalesPlanLine } from '../../api/salesPlans';
import type { VersionKpi } from '../../api/salesPlanKpis';
import { metricLabel } from '../../utils/salesPlanMetric';
import { isCountKpi, isPointsKpi } from '../../utils/salesPlanCount';
import { isWeightKpi } from '../../utils/salesPlanWeight';
import { periodEnded } from '../../utils/salesPlanAttainment';

const props = defineProps<{
    planId: string;
    versionId: string;
    metric: VersionKpi;
    // The lines shown at the top of the tree; the fact table starts with these.
    lines: SalesPlanLine[];
    // Lines open down to the partners; a territory plan has the partners tab instead.
    expandable: boolean;
    periodEnd: string;
}>();

const { t } = useI18n();
const fact = useSalesPlanFact(() => props.versionId);
const drill = useSalesPlanFactDrill(
    () => props.versionId,
    () => props.metric.code,
);
const scrollEl = ref<HTMLElement | null>(null);
const fade = useHorizontalScrollFade(() => scrollEl.value);

const rows = computed(() =>
    fact.rows.value
        .filter(r => r.metric === props.metric.code)
        .flatMap(r => {
            const line = props.lines.find(l => l.id === r.lineId);
            return line ? [{ ...r, line }] : [];
        }),
);
const rangeChangedOn = computed(
    () => rows.value.find(r => r.rangeChangedOn)?.rangeChangedOn ?? null,
);
const linesWithoutVat = computed(
    () =>
        rows.value.some(r => r.linesWithoutVat) ||
        [...drill.nodes.values()].some(n => n.children.some(c => c.fact?.linesWithoutVat)),
);
const ended = computed(() => periodEnded(props.periodEnd));
const computedAt = computed(() => rows.value[0]?.computedAt ?? null);
</script>

<template>
    <MvPanel :title="t('salesPlans.fact.title')">
        <MvNotice v-if="!metric.factSource" variant="info">{{
            t('salesPlans.fact.metricUnavailable', {
                metric: metricLabel(metric.code, metric.name),
            })
        }}</MvNotice>
        <MvErrorState
            :retry-label="t('common.retry')"
            v-else-if="fact.failed.value"
            :title="t('salesPlans.fact.loadFailedTitle')"
            :message="t('salesPlans.fact.loadFailedMessage')"
            @retry="fact.reload"
        />
        <MvSkeleton v-else-if="fact.loading.value" />
        <MvNotice v-else-if="!rows.length" variant="info">{{
            t('salesPlans.fact.empty')
        }}</MvNotice>
        <template v-else>
            <MvNotice v-if="rangeChangedOn" variant="info">{{
                t('salesPlans.fact.rangeChanged', { date: formatDate(rangeChangedOn) })
            }}</MvNotice>
            <MvNotice v-if="linesWithoutVat" variant="info">{{
                t('salesPlans.fact.linesWithoutVat')
            }}</MvNotice>
            <div class="sales-plan-fact__host">
                <div ref="scrollEl" class="sales-plan-fact__scroll">
                    <table class="sales-plan-fact">
                        <thead>
                            <tr>
                                <th>{{ t('salesPlans.fact.line') }}</th>
                                <th class="sales-plan-fact__num">
                                    {{ t('salesPlans.fact.plan') }}
                                </th>
                                <th class="sales-plan-fact__num">
                                    {{ t('salesPlans.fact.fact') }}
                                </th>
                                <th class="sales-plan-fact__num">{{ t('salesPlans.fact.gap') }}</th>
                                <th class="sales-plan-fact__num">
                                    {{ t('salesPlans.fact.attainment') }}
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            <SalesPlanFactRows
                                v-for="row in rows"
                                :key="row.lineId"
                                :plan-id="planId"
                                :line="row.line"
                                :figures="row"
                                :drill="expandable ? drill : null"
                                :count="isCountKpi(metric)"
                                :weight="isWeightKpi(metric)"
                                :points="isPointsKpi(metric)"
                                :ended="ended"
                            />
                        </tbody>
                    </table>
                </div>
                <MvScrollFadeOverlay
                    :can-scroll-left="fade.canScrollLeft.value"
                    :can-scroll-right="fade.canScrollRight.value"
                    @scroll-left="fade.scrollBy(-1)"
                    @scroll-right="fade.scrollBy(1)"
                />
            </div>
            <p v-if="computedAt" class="sales-plan-fact__time">
                {{ t('salesPlans.fact.computedAt', { time: formatDateTime(computedAt) }) }}
            </p>
        </template>
    </MvPanel>
</template>

<style scoped>
.sales-plan-fact__host {
    position: relative;
}
.sales-plan-fact__scroll {
    overflow-x: auto;
}
.sales-plan-fact {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    color: var(--app-text-body2);
}
.sales-plan-fact th {
    padding: 8px 10px;
    text-align: left;
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 600;
    border-bottom: 1px solid var(--app-nav-border);
}
.sales-plan-fact__num {
    text-align: right !important;
    white-space: nowrap;
}
.sales-plan-fact__time {
    margin: 10px 0 0;
    color: var(--app-text-grey);
    font-size: 12px;
}
</style>
