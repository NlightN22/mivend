<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvErrorState,
    MvNotice,
    MvPanel,
    MvProgressBar,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import {
    fetchPartnerCreditSummary,
    type PartnerCreditSummary,
} from '../../api/partnerCreditSummary';
import type { PartnerFinanceState } from '../../composables/usePartnerFinance';
import { formatDate, formatMoney } from '../../i18n/format';
import { agingBuckets, staleDays, usageVariant } from '../../utils/partnerFinanceView';
import OverdueBreakdownDialog from './OverdueBreakdownDialog.vue';
import OverdueFigure from './OverdueFigure.vue';

const props = defineProps<{ state: PartnerFinanceState; partnerId?: string }>();
const { t } = useI18n();
const finance = computed(() => props.state.finance.value);
const stale = computed(() => staleDays(finance.value?.exchangeAsOf ?? null));
const shown = ref<{ id: string; name: string }[] | null>(null);
function openOverdue(currency: string): void {
    shown.value = (finance.value?.counterparties ?? [])
        .filter(c => c.figures.some(f => f.currency === currency && f.overdueMinor > 0))
        .map(c => ({ id: c.counterpartyId, name: c.name }));
}
const orderCredit = ref<PartnerCreditSummary | null>(null);
async function loadOrderCredit(): Promise<void> {
    if (!props.partnerId) return;
    try {
        orderCredit.value = await fetchPartnerCreditSummary(props.partnerId);
    } catch (e) {
        console.warn('[partners] could not load the credit at an order:', e);
    }
}
onMounted(loadOrderCredit);
watch(() => props.partnerId, loadOrderCredit);
const rubles = (value: number): string => formatMoney(Math.round(value * 100), 'RUB');
const limitMoney = (minor: number): string =>
    formatMoney(minor, finance.value?.limitCurrency ?? '');
const variant = computed(() =>
    finance.value?.usedMinor != null && finance.value.creditLimitMinor
        ? usageVariant(finance.value.usedMinor, finance.value.creditLimitMinor)
        : 'normal',
);
</script>

<template>
    <MvPanel data-testid="partner-receivables">
        <h2 class="receivables__title">{{ t('partners.view.finance.receivables.title') }}</h2>
        <MvSkeleton v-if="state.loading.value && !finance" />
        <MvErrorState
            v-else-if="state.failed.value"
            :retry-label="t('common.retry')"
            :title="t('partners.view.finance.receivables.loadFailedTitle')"
            :message="t('partners.view.finance.receivables.loadFailedMessage')"
            @retry="state.load"
        />
        <MvNotice v-else-if="!finance" variant="info">{{
            t('partners.view.finance.receivables.unavailable')
        }}</MvNotice>
        <template v-else>
            <p class="receivables__asof" data-testid="receivables-asof">
                {{
                    finance.dataAsOf
                        ? t('partners.view.finance.receivables.asOf', {
                              date: formatDate(finance.dataAsOf),
                          })
                        : t('partners.view.finance.receivables.noData')
                }}
            </p>
            <MvNotice v-if="stale !== null" variant="warning" data-testid="receivables-stale">{{
                t('partners.view.finance.receivables.stale', { n: stale })
            }}</MvNotice>
            <MvNotice
                v-if="finance.counterpartiesWithoutData > 0"
                variant="warning"
                data-testid="receivables-partial"
                >{{
                    t('partners.view.finance.receivables.partial', {
                        n: finance.counterpartiesWithoutData,
                        total: finance.counterpartiesVisible,
                    })
                }}</MvNotice
            >
            <div class="receivables__credit">
                <MvStatusBadge
                    v-if="!finance.hasCredit"
                    variant="neutral"
                    data-testid="prepayment"
                    >{{ t('partners.view.finance.receivables.prepayment') }}</MvStatusBadge
                >
                <template v-else-if="finance.usedMinor !== null && finance.creditLimitMinor">
                    <MvProgressBar
                        data-testid="usage-bar"
                        :value="finance.usedMinor"
                        :max="finance.creditLimitMinor"
                        :variant="variant"
                        :label="
                            t('partners.view.finance.receivables.usage', {
                                used: limitMoney(finance.usedMinor),
                                limit: limitMoney(finance.creditLimitMinor),
                            })
                        "
                    />
                </template>
                <dl class="receivables__grid">
                    <div data-testid="receivables-used">
                        <dt>{{ t('partners.view.finance.used') }}</dt>
                        <dd>
                            {{
                                finance.usedMinor === null
                                    ? t('partners.view.finance.receivables.unknown')
                                    : limitMoney(finance.usedMinor)
                            }}
                        </dd>
                    </div>
                    <div v-if="finance.hasCredit" data-testid="receivables-available">
                        <dt>{{ t('partners.view.finance.available') }}</dt>
                        <dd :class="{ receivables__over: (finance.availableMinor ?? 0) < 0 }">
                            {{
                                finance.availableMinor === null
                                    ? t('partners.view.finance.receivables.unknown')
                                    : limitMoney(finance.availableMinor)
                            }}
                        </dd>
                    </div>
                </dl>
                <div
                    v-if="orderCredit && orderCredit.hasCredit"
                    data-testid="receivables-order-credit"
                >
                    <h3 class="receivables__subtitle">
                        {{ t('partners.view.finance.receivables.order.title') }}
                    </h3>
                    <dl class="receivables__grid">
                        <div>
                            <dt>{{ t('partners.view.finance.receivables.order.used') }}</dt>
                            <dd>{{ rubles(orderCredit.used) }}</dd>
                        </div>
                        <div>
                            <dt>{{ t('partners.view.finance.receivables.order.available') }}</dt>
                            <dd :class="{ receivables__over: orderCredit.available < 0 }">
                                {{ rubles(orderCredit.available) }}
                            </dd>
                        </div>
                    </dl>
                    <p class="receivables__muted">
                        {{ t('partners.view.finance.receivables.order.hint') }}
                    </p>
                </div>
            </div>
            <p v-if="!finance.currencies.length" class="receivables__muted">
                {{ t('partners.view.finance.receivables.noDebt') }}
            </p>
            <section
                v-for="c in finance.currencies"
                :key="c.currency"
                class="receivables__currency"
                :data-testid="`receivables-${c.currency}`"
            >
                <h3 class="receivables__subtitle">{{ c.currency }}</h3>
                <dl class="receivables__grid">
                    <div>
                        <dt>{{ t('partners.view.finance.counterparties.balance') }}</dt>
                        <dd>{{ formatMoney(c.balanceMinor, c.currency) }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('partners.view.finance.receivables.debt') }}</dt>
                        <dd>{{ formatMoney(c.debtMinor, c.currency) }}</dd>
                    </div>
                    <div>
                        <dt>{{ t('partners.view.finance.overdue') }}</dt>
                        <dd>
                            <OverdueFigure
                                :text="formatMoney(c.overdueMinor, c.currency)"
                                :disabled="c.overdueMinor <= 0"
                                @open="openOverdue(c.currency)"
                            />
                        </dd>
                    </div>
                </dl>
                <h4 class="receivables__aging">
                    {{ t('partners.view.finance.receivables.aging') }}
                </h4>
                <ul class="receivables__list">
                    <li v-for="[key, amount] in agingBuckets(c)" :key="key">
                        <span>{{ t(`partners.view.finance.receivables.buckets.${key}`) }}</span>
                        <span>{{ formatMoney(amount, c.currency) }}</span>
                    </li>
                </ul>
            </section>
        </template>
        <OverdueBreakdownDialog v-if="shown" :counterparties="shown" @close="shown = null" />
    </MvPanel>
</template>

<style scoped>
.receivables__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.receivables__subtitle {
    margin: 12px 0 8px;
    font-size: 15px;
}

.receivables__aging {
    margin: 8px 0 4px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.receivables__asof,
.receivables__muted {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}

.receivables__credit {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 8px 0;
}

.receivables__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 12px;
    margin: 0;
}

.receivables__grid dt {
    color: var(--app-text-grey);
    font-size: 13px;
}

.receivables__grid dd {
    margin: 2px 0 0;
    font-weight: 600;
}

.receivables__over {
    color: var(--app-danger-fg);
}

.receivables__list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 4px 12px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.receivables__list li {
    display: flex;
    flex-direction: column;
    font-size: 13px;
}

.receivables__list li > span:first-child {
    color: var(--app-text-grey);
}

@media (max-width: 600px) {
    .receivables__list li {
        flex-direction: row;
        justify-content: space-between;
        gap: 8px;
    }
}
</style>
