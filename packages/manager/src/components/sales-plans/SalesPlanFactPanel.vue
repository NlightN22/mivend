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
import { useCurrency } from '../../composables/useCurrency';
import { useSalesPlanFact } from '../../composables/useSalesPlanFact';
import type { SalesPlanLine } from '../../api/salesPlans';
import type { VersionKpi } from '../../api/salesPlanKpis';
import { factReasonKey } from '../../utils/salesPlanFactReason';
import { metricLabel } from '../../utils/salesPlanMetric';

const props = defineProps<{
    versionId: string;
    metric: VersionKpi;
    // The lines shown at the top of the tree; the fact table lists only these.
    lines: SalesPlanLine[];
}>();

const { t } = useI18n();
const { formatMinorExact } = useCurrency();
const fact = useSalesPlanFact(() => props.versionId);
const scrollEl = ref<HTMLElement | null>(null);
const fade = useHorizontalScrollFade(() => scrollEl.value);

const rows = computed(() =>
    fact.rows.value
        .filter(r => r.metric === props.metric.code)
        .flatMap(r => {
            const line = props.lines.find(l => l.id === r.lineId);
            return line ? [{ ...r, name: line.subjectName ?? line.subjectId }] : [];
        }),
);
const rangeChangedOn = computed(
    () => rows.value.find(r => r.rangeChangedOn)?.rangeChangedOn ?? null,
);
const linesWithoutVat = computed(() => rows.value.some(r => r.linesWithoutVat));
const computedAt = computed(() => rows.value[0]?.computedAt ?? null);
const money = (value: number | null): string =>
    value === null ? t('salesPlans.fact.unavailable') : formatMinorExact(Number(value));
// A missing fact says why in words, never a bare zero or dash.
const factText = (row: { fact: number | null; unavailableReason: string | null }): string =>
    row.fact === null ? t(factReasonKey(row.unavailableReason)) : money(row.fact);
</script>

<template>
    <MvPanel :title="t('salesPlans.fact.title')">
        <MvNotice v-if="!metric.factSource" variant="info">{{
            t('salesPlans.fact.metricUnavailable', {
                metric: metricLabel(metric.code, metric.name),
            })
        }}</MvNotice>
        <MvErrorState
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
                            </tr>
                        </thead>
                        <tbody>
                            <tr v-for="row in rows" :key="row.lineId">
                                <td>{{ row.name }}</td>
                                <td class="sales-plan-fact__num">{{ money(row.plan) }}</td>
                                <td class="sales-plan-fact__num sales-plan-fact__fact">
                                    {{ factText(row) }}
                                </td>
                                <td class="sales-plan-fact__num">{{ money(row.gap) }}</td>
                            </tr>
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
.sales-plan-fact td {
    padding: 8px 10px;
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
.sales-plan-fact__fact {
    white-space: normal !important;
    min-width: 220px;
    max-width: 320px;
    color: var(--app-text-grey);
}
</style>
