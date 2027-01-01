<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ConcentrationCurrency } from '../../api/salesConcentration';
import { formatPercent, moneyTag } from '../../i18n/format';

const props = defineProps<{ currency: ConcentrationCurrency }>();
const { t } = useI18n();

const money = (value: string): string =>
    new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 0 }).format(Number(value));
const classes = computed(() => props.currency.classes);
</script>

<template>
    <section class="sc-currency" data-testid="concentration-currency">
        <h4 class="sc-currency__title">
            {{ t('salesConcentration.currencyTitle', { currency: currency.currency }) }}
        </h4>
        <p class="sc-total">
            {{ t('salesConcentration.total') }}:
            <strong>{{ money(currency.totalAmount) }} {{ currency.currency }}</strong>
        </p>
        <div
            class="sc-bar"
            role="img"
            :aria-label="t('salesConcentration.barLabel', { currency: currency.currency })"
        >
            <span
                v-for="c in classes"
                :key="c.abcClass"
                class="sc-bar__segment"
                :class="`sc-bar__segment--${c.abcClass}`"
                :style="{ width: `${Number(c.share)}%` }"
            />
        </div>
        <ul class="sc-classes">
            <li v-for="c in classes" :key="c.abcClass" data-testid="concentration-class">
                <span class="sc-swatch" :class="`sc-bar__segment--${c.abcClass}`" />
                <strong>{{ t(`salesConcentration.class.${c.abcClass}`) }}</strong>
                <span>{{ formatPercent(Number(c.share)) }} %</span>
                <span>{{ money(c.amount) }} {{ currency.currency }}</span>
                <span class="sc-muted">{{
                    t('salesConcentration.classCounterparties', { count: c.count }, c.count)
                }}</span>
            </li>
        </ul>
        <div class="sc-scroll">
            <table class="sc-table">
                <thead>
                    <tr>
                        <th scope="col">{{ t('salesConcentration.columns.rank') }}</th>
                        <th scope="col">{{ t('salesConcentration.columns.counterparty') }}</th>
                        <th scope="col" class="sc-num">
                            {{ t('salesConcentration.columns.amount') }}
                        </th>
                        <th scope="col" class="sc-num">
                            {{ t('salesConcentration.columns.share') }}
                        </th>
                        <th scope="col" class="sc-num">
                            {{ t('salesConcentration.columns.cumulative') }}
                        </th>
                        <th scope="col">{{ t('salesConcentration.columns.class') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="r in currency.rows" :key="r.rank" data-testid="concentration-row">
                        <td>{{ r.rank }}</td>
                        <td>
                            <RouterLink
                                v-if="r.counterpartyId"
                                :to="`/customers/${r.counterpartyId}`"
                                >{{ r.name }}</RouterLink
                            >
                            <span v-else class="sc-muted">{{
                                t('salesConcentration.unnamed')
                            }}</span>
                        </td>
                        <td class="sc-num">{{ money(r.amount) }}</td>
                        <td class="sc-num">{{ formatPercent(Number(r.share)) }}</td>
                        <td class="sc-num">{{ formatPercent(Number(r.cumulativeShare)) }}</td>
                        <td>
                            <span class="sc-class" :class="`sc-class--${r.abcClass}`">{{
                                r.abcClass
                            }}</span>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
        <p v-if="currency.cut" class="sc-note" data-testid="concentration-cut">
            {{
                t('salesConcentration.cut', {
                    shown: currency.rows.length,
                    ranked: currency.rankedCount,
                })
            }}
        </p>
        <p v-if="currency.notPositiveCount > 0" class="sc-note">
            {{ t('salesConcentration.notPositive', { count: currency.notPositiveCount }) }}
        </p>
    </section>
</template>

<style scoped>
.sc-currency + .sc-currency {
    margin-top: 24px;
}
.sc-currency__title {
    margin: 0 0 4px;
    color: var(--app-text-body2);
    font-size: 14px;
    font-weight: 600;
}
.sc-total {
    margin: 0 0 8px;
    color: var(--app-text-deep);
}
.sc-bar {
    display: flex;
    gap: 2px;
    height: 12px;
}
.sc-bar__segment {
    min-width: 2px;
    border-radius: 2px;
}
.sc-bar__segment--A {
    background: var(--app-chart-1);
}
.sc-bar__segment--B {
    background: var(--app-chart-2);
}
.sc-bar__segment--C {
    background: var(--app-chart-6);
}
.sc-classes {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 8px 0 12px;
    padding: 0;
    list-style: none;
    color: var(--app-text-body2);
    font-size: 13px;
}
.sc-classes li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
}
.sc-swatch {
    width: 10px;
    height: 10px;
    border-radius: 2px;
}
.sc-scroll {
    overflow-x: auto;
}
.sc-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
}
.sc-table th,
.sc-table td {
    padding: 6px 8px;
    text-align: left;
    white-space: nowrap;
}
.sc-table th {
    color: var(--app-text-grey);
    font-weight: 600;
}
.sc-table td {
    border-top: 1px solid var(--app-row-border);
    color: var(--app-text-deep);
}
.sc-num {
    text-align: right !important;
    font-variant-numeric: tabular-nums;
}
.sc-class {
    font-weight: 700;
}
.sc-class--A {
    border-bottom: 2px solid var(--app-chart-1);
}
.sc-class--B {
    border-bottom: 2px solid var(--app-chart-2);
}
.sc-class--C {
    border-bottom: 2px solid var(--app-chart-6);
}
.sc-muted {
    color: var(--app-text-grey);
}
.sc-note {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
