<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    currencySymbol,
    MvAreaChart,
    MvNotice,
    MvSkeleton,
    useIsMobileViewport,
} from '@mivend/ui-kit';
import type { SalesDynamicsCard } from '../../api/salesDynamics';
import { buildDynamicsChart, yearsLabel } from '../../api/salesDynamicsSeries';
import { formatMoney, moneyTag } from '../../i18n/format';
import { formatAxisTick } from '../../i18n/formatAxis';
import SalesDynamicsKpi from './SalesDynamicsKpi.vue';

const props = defineProps<{
    card: SalesDynamicsCard | null;
    loading: boolean;
    failed: boolean;
    period: number;
}>();
const { t } = useI18n();
const mobile = useIsMobileViewport(640);

const axis = (value: number): string =>
    formatAxisTick(value, {
        thousand: t('salesDynamics.axisThousand', { n: '{n}' }),
        million: t('salesDynamics.axisMillion', { n: '{n}' }),
    });
const exact =
    (currency: string) =>
    (value: number): string =>
        formatMoney(value * 100, currency, { maximumFractionDigits: 0 });
const monthParts = (m: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatPart[] =>
    new Intl.DateTimeFormat(moneyTag(), { ...options, timeZone: 'UTC' }).formatToParts(
        new Date(`${m}T00:00:00Z`),
    );
const monthShort = (m: string): string =>
    monthParts(m, { month: 'short' })
        .find(p => p.type === 'month')
        ?.value.replace(/\.$/, '') ?? m;
const monthTitle = (m: string): string => {
    const parts = monthParts(m, { month: 'long', year: 'numeric' });
    const pick = (type: string): string => parts.find(p => p.type === type)?.value ?? '';
    const month = pick('month');
    return `${month.charAt(0).toLocaleUpperCase(moneyTag())}${month.slice(1)} ${pick('year')}`;
};

const charts = computed(() =>
    (props.card?.currencies ?? []).map(c => {
        const data = buildDynamicsChart(props.card?.months ?? [], c.series, props.period);
        const years = yearsLabel(data.firstYear, data.lastYear);
        const previousYears = yearsLabel(data.firstYear - 1, data.lastYear - 1);
        const legend = (label: string): string =>
            props.card?.lineBasis ? t('salesDynamics.legendBrands', { years: label }) : label;
        return {
            currency: c.currency,
            incomplete: data.incomplete,
            categories: data.months.map(monthShort),
            titles: data.months.map(monthTitle),
            series: [
                {
                    key: 'current',
                    label: t('salesDynamics.salesRow'),
                    legendLabel: legend(years),
                    values: data.current,
                },
            ],
            comparison: {
                label: previousYears,
                legendLabel: legend(previousYears),
                values: data.yearAgo,
                pointLabels: data.months.map(m => String(Number(m.slice(0, 4)) - 1)),
            },
        };
    }),
);
const incomplete = computed(() => charts.value.some(c => c.incomplete));
const lastMonth = computed(() => props.card?.months[props.card.months.length - 1] ?? '');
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
                <SalesDynamicsKpi
                    v-if="c.tile"
                    :currency="c.currency"
                    :tile="c.tile"
                    :month="lastMonth"
                />
                <MvAreaChart
                    class="sd-chart"
                    :categories="charts[ci].categories"
                    :titles="charts[ci].titles"
                    :series="charts[ci].series"
                    :comparison="charts[ci].comparison"
                    :height="mobile ? 180 : 220"
                    :label="
                        t('salesDynamics.chartLabel', {
                            currency: currencySymbol(c.currency, moneyTag()),
                        })
                    "
                    :empty-label="t('salesDynamics.empty')"
                    :format-value="axis"
                    :format-tooltip="exact(c.currency)"
                />
            </section>
            <p v-if="card.unresolvedCurrencies.length" class="sd-note">
                {{ t('salesDynamics.unresolved', { list: card.unresolvedCurrencies.join(', ') }) }}
            </p>
            <p v-if="incomplete" class="sd-note" data-testid="sales-dynamics-incomplete">
                {{ t('salesDynamics.incompleteMonth') }}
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
.sd-currency + .sd-currency {
    margin-top: 24px;
}
.sd-chart {
    margin-top: 16px;
}
.sd-note,
.sd-empty {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
