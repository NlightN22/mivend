<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { currencySymbol, MvNotice, MvSkeleton, MvTrendChart } from '@mivend/ui-kit';
import type { SalesDynamicsCard } from '../../api/salesDynamics';
import { buildDynamicsChart } from '../../api/salesDynamicsSeries';
import { formatMoney, moneyTag } from '../../i18n/format';
import SalesDynamicsTile from './SalesDynamicsTile.vue';

const props = defineProps<{ card: SalesDynamicsCard | null; loading: boolean; failed: boolean }>();
const { t } = useI18n();

const compact = (value: number): string =>
    new Intl.NumberFormat(moneyTag(), { notation: 'compact', maximumFractionDigits: 1 }).format(
        value,
    );
const exact =
    (currency: string) =>
    (value: number): string =>
        formatMoney(value * 100, currency, { maximumFractionDigits: 0 });
const monthLabel = (m: string): string =>
    new Intl.DateTimeFormat(moneyTag(), {
        month: 'short',
        year: '2-digit',
        timeZone: 'UTC',
    }).format(new Date(`${m}T00:00:00Z`));
const charts = computed(() =>
    (props.card?.currencies ?? []).map(c => {
        const data = buildDynamicsChart(props.card?.months ?? [], c.series);
        return {
            currency: c.currency,
            symbol: currencySymbol(c.currency, moneyTag()),
            categories: data.months.map(monthLabel),
            series: data.series.map(s => ({
                ...s,
                label: s.key === 'total' ? t('salesDynamics.legendCurrent') : s.label,
            })),
            comparison: { label: t('salesDynamics.legendYearAgo'), values: data.yearAgo },
            trend: { label: t('salesDynamics.legendTrend'), values: data.trend },
        };
    }),
);
const stateKey = computed(() => {
    const state = props.card?.state;
    return state && state !== 'OK' ? `salesDynamics.state.${state}` : null;
});
</script>

<template>
    <MvSkeleton v-if="loading && !card" height="160px" />
    <MvNotice v-else-if="failed" variant="warning">{{
        t('salesDynamics.state.UNAVAILABLE')
    }}</MvNotice>
    <template v-else-if="card">
        <MvNotice v-if="stateKey" variant="warning">{{ t(stateKey) }}</MvNotice>
        <template v-else>
            <MvNotice v-if="card.partiallyVisible" variant="info">
                {{ t('salesDynamics.partial') }}
            </MvNotice>
            <p v-if="card.currencies.length === 0" class="sd-empty">
                {{ t('salesDynamics.empty') }}
            </p>
            <section v-for="(c, ci) in card.currencies" :key="c.currency" class="sd-currency">
                <SalesDynamicsTile v-if="c.tile" :currency="c.currency" :tile="c.tile" />
                <h4 class="sd-currency__title">
                    {{ t('salesDynamics.chartTitle', { currency: charts[ci].symbol }) }}
                </h4>
                <MvTrendChart
                    :categories="charts[ci].categories"
                    :series="charts[ci].series"
                    :comparison="charts[ci].comparison"
                    :trend="charts[ci].trend"
                    :height="180"
                    :label="t('salesDynamics.chartLabel', { currency: charts[ci].symbol })"
                    :empty-label="t('salesDynamics.empty')"
                    :format-value="compact"
                    :format-tooltip="exact(c.currency)"
                />
            </section>
            <p v-if="card.unresolvedCurrencies.length" class="sd-note">
                {{
                    t('salesDynamics.unresolved', {
                        list: card.unresolvedCurrencies.join(', '),
                    })
                }}
            </p>
            <p class="sd-note">
                {{
                    t(
                        card.lineBasis
                            ? 'salesDynamics.captionLines'
                            : 'salesDynamics.captionDocuments',
                    )
                }}
            </p>
        </template>
    </template>
</template>

<style scoped>
.sd-currency {
    margin-top: 12px;
}
.sd-currency + .sd-currency {
    margin-top: 24px;
}
.sd-currency__title {
    margin: 12px 0 4px;
    color: var(--app-text-body2);
    font-size: 14px;
    font-weight: 600;
}
.sd-note,
.sd-empty {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
