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
import type { TopPartners } from '../../api/topPartners';
import { buildTopPartnersSeries, shareOf } from '../../api/topPartnersSeries';
import { businessMonth } from '../../api/salesDynamics';
import { formatMoney, formatPercent, moneyTag } from '../../i18n/format';
import { formatAxisTick } from '../../i18n/formatAxis';
import { monthShort, monthTitle } from '../../i18n/formatMonth';

const props = defineProps<{ card: TopPartners | null; loading: boolean; failed: boolean }>();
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
const total = (value: string, currency: string): string =>
    formatMoney(Number(value) * 100, currency, { maximumFractionDigits: 0 });
const incomplete = computed(
    () => props.card?.months[props.card.months.length - 1]?.slice(0, 7) === businessMonth(),
);
const stateKey = computed(() => {
    const state = props.card?.state;
    return state && state !== 'OK' ? `topPartners.state.${state}` : null;
});
</script>

<template>
    <MvSkeleton v-if="loading && !card" height="160px" />
    <MvNotice v-else-if="failed" variant="warning">{{
        t('topPartners.state.UNAVAILABLE')
    }}</MvNotice>
    <template v-else-if="card">
        <MvNotice v-if="stateKey" variant="warning">{{ t(stateKey) }}</MvNotice>
        <template v-else>
            <MvNotice v-if="card.partiallyVisible" variant="info">{{
                t('topPartners.partial')
            }}</MvNotice>
            <p v-if="card.currencies.length === 0" class="tp-note">{{ t('topPartners.empty') }}</p>
            <section
                v-for="c in card.currencies"
                :key="c.currency"
                class="tp-currency"
                data-testid="top-partners-currency"
            >
                <h4 class="tp-currency__title">
                    {{ t('topPartners.currencyTitle', { currency: c.currency }) }}
                </h4>
                <MvAreaChart
                    :categories="card.months.map(monthShort)"
                    :titles="card.months.map(monthTitle)"
                    :series="buildTopPartnersSeries(c)"
                    :height="mobile ? 180 : 220"
                    :label="
                        t('topPartners.chartLabel', {
                            currency: currencySymbol(c.currency, moneyTag()),
                        })
                    "
                    :empty-label="t('topPartners.empty')"
                    :format-value="axis"
                    :format-tooltip="exact(c.currency)"
                />
                <table class="tp-table">
                    <thead>
                        <tr>
                            <th>{{ t('topPartners.columns.rank') }}</th>
                            <th>{{ t('topPartners.columns.partner') }}</th>
                            <th class="tp-num">{{ t('topPartners.columns.amount') }}</th>
                            <th class="tp-num">{{ t('topPartners.columns.share') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="row in c.rows" :key="row.partnerId">
                            <td>{{ row.rank }}</td>
                            <td>
                                <RouterLink :to="`/partners/${row.partnerId}`">{{
                                    row.partnerName
                                }}</RouterLink>
                                <small>{{ row.partnerNumber }}</small>
                            </td>
                            <td class="tp-num">{{ total(row.amount, c.currency) }}</td>
                            <td class="tp-num">
                                {{ formatPercent(shareOf(row.amount, c.totalAmount)) }}
                            </td>
                        </tr>
                    </tbody>
                </table>
                <p class="tp-note">
                    {{ t('topPartners.ranked', { count: c.rankedCount, shown: c.rows.length }) }}
                </p>
            </section>
            <p v-if="card.unresolvedCurrencies.length" class="tp-note">
                {{ t('topPartners.unresolved', { list: card.unresolvedCurrencies.join(', ') }) }}
            </p>
            <p v-if="incomplete" class="tp-note" data-testid="top-partners-incomplete">
                {{ t('topPartners.incompleteMonth') }}
            </p>
            <p class="tp-note">{{ t('topPartners.caption') }}</p>
        </template>
    </template>
</template>

<style scoped>
.tp-currency + .tp-currency {
    margin-top: 24px;
}
.tp-currency__title {
    margin: 0 0 8px;
    font-size: 14px;
}
.tp-table {
    width: 100%;
    margin-top: 12px;
    border-collapse: collapse;
    font-size: 13px;
}
.tp-table th,
.tp-table td {
    padding: 4px 8px;
    text-align: left;
}
.tp-table small {
    margin-left: 6px;
    color: var(--app-text-grey);
}
.tp-table .tp-num {
    text-align: right;
    white-space: nowrap;
}
.tp-note {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
