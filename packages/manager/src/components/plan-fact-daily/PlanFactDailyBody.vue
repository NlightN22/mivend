<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvAreaChart, MvNotice, MvSkeleton, useIsMobileViewport } from '@mivend/ui-kit';
import type { PlanFactDaily } from '../../api/planFactDaily';
import { attainmentPercent, buildPlanFactChart } from '../../api/planFactDailySeries';
import { useCurrency } from '../../composables/useCurrency';
import { formatDate, formatPercent } from '../../i18n/format';
import { formatAxisTick } from '../../i18n/formatAxis';

const props = defineProps<{ card: PlanFactDaily | null; loading: boolean; failed: boolean }>();
const { t } = useI18n();
const mobile = useIsMobileViewport(640);
const { formatMinor, currencySymbol } = useCurrency();

const data = computed(() => (props.card?.state === 'OK' ? buildPlanFactChart(props.card) : null));
const percent = computed(() => (props.card ? attainmentPercent(props.card) : null));
const axis = (value: number): string =>
    formatAxisTick(value, {
        thousand: t('salesDynamics.axisThousand', { n: '{n}' }),
        million: t('salesDynamics.axisMillion', { n: '{n}' }),
    });
const exact = (value: number): string => formatMinor(Math.round(value * 100));
const noSales = computed(() => data.value !== null && data.value.fact.every(v => !v));
</script>

<template>
    <MvSkeleton v-if="loading && !card" height="160px" />
    <MvNotice v-else-if="failed" variant="warning">{{ t('planFactDaily.failed') }}</MvNotice>
    <template v-else-if="card">
        <MvNotice v-if="card.state !== 'OK'" variant="info" data-testid="plan-fact-daily-state">{{
            t(`planFactDaily.state.${card.state}`)
        }}</MvNotice>
        <template v-else-if="data">
            <p class="pf-figures">
                <span
                    >{{ t('planFactDaily.planLabel') }}:
                    <b>{{ formatMinor(card.plan ?? 0) }}</b></span
                >
                <span
                    >{{ t('planFactDaily.factLabel') }}:
                    <b>{{ formatMinor(card.fact ?? 0) }}</b></span
                >
                <span v-if="percent !== null">{{
                    t('planFactDaily.attained', { percent: formatPercent(percent) })
                }}</span>
            </p>
            <MvAreaChart
                class="pf-chart"
                :categories="data.days.map(d => String(Number(d.slice(8))))"
                :titles="data.days.map(d => formatDate(d))"
                :series="[{ key: 'fact', label: t('planFactDaily.factRow'), values: data.fact }]"
                :comparison="{ label: t('planFactDaily.paceRow'), values: data.pace }"
                :height="mobile ? 180 : 220"
                :label="t('planFactDaily.chartLabel', { currency: currencySymbol() })"
                :empty-label="t('planFactDaily.empty')"
                :format-value="axis"
                :format-tooltip="exact"
            />
            <p v-if="noSales" class="pf-note">{{ t('planFactDaily.empty') }}</p>
            <p class="pf-note">{{ t('planFactDaily.caption') }}</p>
        </template>
    </template>
</template>

<style scoped>
.pf-figures {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
    margin: 0;
}
.pf-chart {
    margin-top: 16px;
}
.pf-note {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
