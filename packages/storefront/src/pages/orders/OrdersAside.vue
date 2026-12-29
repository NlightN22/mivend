<script setup lang="ts">
import { useCreditSummary } from '../../composables/useCreditSummary';
import { formatMoney as formatLocaleMoney } from '../../i18n/format';
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { useCurrency } from '../../composables/useCurrency';
import { shopApi } from '../../api/client';
import { MyAdvanceBalanceDocument } from '../../api/generated/graphql';

const { t } = useI18n();
const authStore = useAuthStore();
const { formatCurrencyAmount } = useCurrency();
const creditSummary = useCreditSummary();

const availableLimit = computed(() => {
    const credit = creditSummary.value;
    if (!credit || !credit.hasCredit) return '—';
    return formatCurrencyAmount(credit.available);
});

const paymentDelay = computed(() => {
    const days = authStore.counterparty?.paymentDelayDays;
    return days != null && days > 0 ? t('orders.aside.days', days) : '—';
});

// Payments live on /proforma-invoices (see docs/payments.md "Organizations"); this only links there.
const advanceBalances = ref<{ amount: number; currencyCode: string }[]>([]);

function formatMoney(cents: number, currency: string): string {
    return formatLocaleMoney(cents / 100, currency);
}

const advanceTotal = computed(() =>
    advanceBalances.value.map(a => formatMoney(a.amount, a.currencyCode)).join(', '),
);

onMounted(async () => {
    const result = await shopApi(MyAdvanceBalanceDocument, {});
    advanceBalances.value = result.myAdvanceBalance;
});
</script>

<template>
    <aside class="orders-aside">
        <div class="aside-card">
            <div class="aside-title">{{ $t('orders.aside.paymentsTitle') }}</div>
            <div class="aside-subtitle">
                {{ $t('orders.aside.paymentsText') }}
            </div>
            <router-link to="/proforma-invoices" class="wide-btn orange">{{
                $t('orders.aside.goToProformas')
            }}</router-link>
        </div>

        <div class="aside-card">
            <div class="aside-title">{{ $t('orders.aside.balanceTitle') }}</div>
            <div class="aside-line">
                <span>{{ $t('orders.aside.availableLimit') }}</span
                ><strong>{{ availableLimit }}</strong>
            </div>
            <div class="aside-line">
                <span>{{ $t('orders.aside.paymentDelay') }}</span
                ><strong>{{ paymentDelay }}</strong>
            </div>
            <div v-if="advanceBalances.length" class="aside-line">
                <span>{{ $t('orders.aside.advanceBalance') }}</span
                ><strong>{{ advanceTotal }}</strong>
            </div>
        </div>
    </aside>
</template>

<style scoped>
.orders-aside {
    position: sticky;
    top: 118px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}

.aside-card {
    background: var(--app-surface);
    border: 1px solid var(--app-border-glass);
    border-radius: 28px;
    box-shadow: 0 14px 36px var(--app-ink-08);
    padding: 20px;
}

.aside-title {
    font-size: 18px;
    font-weight: 950;
    letter-spacing: -0.035em;
    margin-bottom: 8px;
}

.aside-subtitle {
    color: var(--app-nav-label);
    font-size: 13px;
    line-height: 1.45;
    margin-bottom: 14px;
}

.wide-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 48px;
    border: 0;
    border-radius: 16px;
    background: var(--app-brand-fill);
    color: var(--app-on-accent);
    font-weight: 950;
    font-family: inherit;
    font-size: 15px;
    text-decoration: none;
    cursor: pointer;
    transition: 0.14s ease;
}

.wide-btn:hover {
    background: var(--app-brand-fill-hover);
}
.wide-btn.orange {
    background: var(--app-accent-orange);
}
.wide-btn.orange:hover {
    background: var(--app-accent-orange-hover);
}
.wide-btn.orange:active {
    background: var(--app-accent-orange-active);
}

.aside-line {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 0;
    border-bottom: 1px solid var(--app-nav-border);
    font-size: 14px;
    color: var(--app-nav-label);
}

.aside-line:last-child {
    border-bottom: none;
}
.aside-line strong {
    color: var(--app-nav-text-strong);
}

@media (max-width: 1180px) {
    .orders-aside {
        position: static;
    }
}
</style>
