<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { CustomerListItem, CustomerCredit } from '../../api/customers';
import { useCurrency } from '../../composables/useCurrency';
import SalesDynamicsPanel from '../sales-dynamics/SalesDynamicsPanel.vue';
import { useAuthStore } from '../../stores/auth';
import CustomerTradingPoints from './CustomerTradingPoints.vue';
import type { ManagerOption } from '../../api/orders';
import { fetchCounterpartyMetrics, type CounterpartyMetrics } from '../../api/counterpartyMetrics';

const props = withDefaults(
    defineProps<{
        customer: CustomerListItem;
        credit: CustomerCredit | null;
        managers?: ManagerOption[];
    }>(),
    { managers: () => [] },
);
const emit = defineEmits<{ changed: [] }>();

const { t, locale } = useI18n();
const canReadAnalytics = useAuthStore().hasPermission('ReadAnalytics');
const { formatWhole, formatMinor } = useCurrency();
// Credit-gated figures stay hidden without their own documented read right (not a forbidden action).
const activity = ref<CounterpartyMetrics | null>(null);
const activityFailed = ref(false);
function cycleText(days: number): string {
    if (Number.isInteger(days)) return t('customers.overview.days', { count: days }, days);
    const shown = new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(days);
    return t('customers.overview.daysFraction', { count: shown });
}
onMounted(async () => {
    try {
        activity.value = await fetchCounterpartyMetrics(props.customer.id);
    } catch {
        activityFailed.value = true;
    }
});
</script>

<template>
    <div class="overview-tab">
        <SalesDynamicsPanel
            v-if="canReadAnalytics"
            class="overview-tab__dynamics"
            subject="counterparty"
            :id="String(customer.id)"
        />
        <div class="overview-tab__contacts">
            <h3>{{ t('customers.overview.contacts') }}</h3>
            <ul v-if="customer.contacts.length">
                <li
                    v-for="contact in customer.contacts"
                    :key="contact.name + (contact.phone ?? '')"
                >
                    <strong>{{ contact.name }}</strong>
                    <span v-if="contact.isPrimary" class="overview-tab__primary">{{
                        t('customers.overview.primary')
                    }}</span>
                    <div class="overview-tab__contact-meta">
                        <span v-if="contact.phone">{{ contact.phone }}</span>
                        <span v-if="contact.email">{{ contact.email }}</span>
                    </div>
                </li>
            </ul>
            <p v-else class="overview-tab__empty">{{ t('customers.overview.noContacts') }}</p>
        </div>

        <dl class="overview-tab__facts">
            <div>
                <dt>{{ t('customers.overview.priceType') }}</dt>
                <dd>{{ customer.priceType ?? '—' }}</dd>
            </div>
            <div v-if="credit">
                <dt>{{ t('customers.overview.creditLimit') }}</dt>
                <dd>{{ formatWhole(credit.creditLimit) }}</dd>
            </div>
            <div v-if="credit">
                <dt>{{ t('customers.overview.debt') }}</dt>
                <dd>{{ formatWhole(credit.creditBalance) }}</dd>
            </div>
            <div v-if="credit">
                <dt>{{ t('customers.overview.available') }}</dt>
                <dd>{{ formatWhole(credit.creditLimit - credit.creditBalance) }}</dd>
            </div>
            <div v-if="credit && credit.paymentDelayDays > 0">
                <dt>{{ t('customers.overview.paymentTerms') }}</dt>
                <dd>
                    {{
                        t(
                            'customers.overview.days',
                            { count: credit.paymentDelayDays },
                            credit.paymentDelayDays,
                        )
                    }}
                </dd>
            </div>
            <div v-if="activity" data-testid="activity-turnover">
                <dt>{{ t('customers.overview.activity.turnover') }}</dt>
                <dd>{{ formatMinor(activity.salesLast30DaysMinor) }}</dd>
            </div>
            <div v-if="activity" data-testid="activity-average-order">
                <dt>{{ t('customers.overview.activity.averageOrder') }}</dt>
                <dd>
                    {{
                        activity.averageOrderLast30DaysMinor === null
                            ? '—'
                            : formatMinor(activity.averageOrderLast30DaysMinor)
                    }}
                </dd>
            </div>
            <div v-if="activity" data-testid="activity-cycle">
                <dt>{{ t('customers.overview.activity.cycle') }}</dt>
                <dd>
                    {{
                        activity.orderingCycleDaysLast30 === null
                            ? '—'
                            : cycleText(activity.orderingCycleDaysLast30)
                    }}
                </dd>
            </div>
        </dl>

        <p v-if="activityFailed" class="overview-tab__empty">
            {{ t('customers.overview.activity.failed') }}
        </p>

        <CustomerTradingPoints
            :customer="customer"
            :managers="managers"
            @changed="emit('changed')"
        />
    </div>
</template>

<style scoped>
.overview-tab {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
}

.overview-tab__dynamics {
    grid-column: 1 / -1;
}

.overview-tab__contacts h3 {
    font-size: 13px;
    margin: 0 0 10px;
    color: var(--el-text-color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.06em;
}

.overview-tab__contacts ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.overview-tab__primary {
    margin-left: 8px;
    font-size: 11px;
    color: var(--el-color-primary-dark-2);
    text-transform: uppercase;
    font-weight: 800;
}

.overview-tab__contact-meta {
    display: flex;
    gap: 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.overview-tab__empty {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.overview-tab__facts {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.overview-tab__facts dt {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-weight: 800;
    color: var(--el-text-color-secondary);
}

.overview-tab__facts dd {
    margin: 2px 0 0;
    font-size: 14px;
}
</style>
