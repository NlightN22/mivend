<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvSkeleton } from '@mivend/ui-kit';
import type { OrderFrequency } from '../../api/orderFrequency';
import { moneyTag } from '../../i18n/format';

const props = defineProps<{
    card: OrderFrequency | null;
    loading: boolean;
    failed: boolean;
}>();
const { t } = useI18n();

const stateKey = computed(() => {
    const state = props.card?.state;
    return state && state !== 'OK' ? `orderFrequency.state.${state}` : null;
});
const money = (value: string): string =>
    new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 0 }).format(Number(value));
const days = (value: string): string =>
    new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 1 }).format(Number(value));
</script>

<template>
    <MvSkeleton v-if="loading && !card" height="160px" />
    <MvNotice v-else-if="failed" variant="warning">{{
        t('orderFrequency.state.UNAVAILABLE')
    }}</MvNotice>
    <template v-else-if="card">
        <MvNotice v-if="stateKey" variant="warning">{{ t(stateKey) }}</MvNotice>
        <template v-else>
            <p v-if="card.customers.length === 0" class="of-note">
                {{ t('orderFrequency.empty') }}
            </p>
            <div v-else class="of-scroll">
                <table class="of-table">
                    <thead>
                        <tr>
                            <th scope="col">{{ t('orderFrequency.columns.customer') }}</th>
                            <th scope="col" class="of-num">
                                {{ t('orderFrequency.columns.orders') }}
                            </th>
                            <th scope="col" class="of-num">
                                {{ t('orderFrequency.columns.amount') }}
                            </th>
                            <th scope="col" class="of-num">
                                {{ t('orderFrequency.columns.average') }}
                            </th>
                            <th scope="col" class="of-num">
                                {{ t('orderFrequency.columns.median') }}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr
                            v-for="(c, index) in card.customers"
                            :key="c.counterpartyId ?? `hidden-${index}`"
                            data-testid="order-frequency-row"
                        >
                            <td>
                                <RouterLink
                                    v-if="c.counterpartyId"
                                    :to="`/customers/${c.counterpartyId}`"
                                    >{{ c.name }}</RouterLink
                                >
                                <span v-else class="of-muted">{{
                                    t('orderFrequency.unnamed')
                                }}</span>
                            </td>
                            <td class="of-num">{{ c.orderCount }}</td>
                            <td class="of-num">
                                <div v-for="f in c.currencies" :key="f.currency">
                                    {{ money(f.amount) }} {{ f.currency }}
                                </div>
                            </td>
                            <td class="of-num">
                                <div v-for="f in c.currencies" :key="f.currency">
                                    <template v-if="f.averageCheck"
                                        >{{ money(f.averageCheck) }} {{ f.currency }}</template
                                    >
                                    <span v-else class="of-muted">-</span>
                                </div>
                            </td>
                            <td class="of-num" data-testid="order-frequency-median">
                                <template v-if="c.medianIntervalDays">{{
                                    t('orderFrequency.days', { count: days(c.medianIntervalDays) })
                                }}</template>
                                <span v-else class="of-muted">{{
                                    t('orderFrequency.notEnough')
                                }}</span>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p v-if="card.cut" class="of-note" data-testid="order-frequency-cut">
                {{ t('orderFrequency.cut', { shown: card.customers.length }) }}
            </p>
            <p v-if="card.unresolvedCurrencies.length" class="of-note">
                {{ t('orderFrequency.unresolved', { list: card.unresolvedCurrencies.join(', ') }) }}
            </p>
            <p class="of-note">{{ t('orderFrequency.caption') }}</p>
        </template>
    </template>
</template>

<style scoped>
.of-scroll {
    overflow-x: auto;
}
.of-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
}
.of-table th,
.of-table td {
    padding: 6px 8px;
    text-align: left;
    white-space: nowrap;
    vertical-align: top;
}

.of-table td:first-child {
    min-width: 140px;
    white-space: normal;
    overflow-wrap: anywhere;
}
.of-table th {
    white-space: normal;
    color: var(--app-text-grey);
    font-weight: 600;
}
.of-table td {
    border-top: 1px solid var(--app-row-border);
    color: var(--app-text-deep);
}
.of-num {
    text-align: right !important;
    font-variant-numeric: tabular-nums;
}
.of-muted {
    color: var(--app-text-grey);
}
.of-note {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
