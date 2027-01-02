<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
    MvBlockError,
    MvKpiCard,
    MvKpiCarousel,
    MvPanel,
    MvStatusBadge,
    MvFilterChips,
    type FilterChip,
} from '@mivend/ui-kit';
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import { useAuthStore } from '../../stores/auth';
import { buildActivityFeed, type DashboardSection } from '../../api/dashboard';
import { getDashboardKpiCards } from '../../api/dashboard-config';
import { REGISTRY_RIGHT } from '../../utils/counterpartyRegistry';
import { useDashboard } from '../../composables/useDashboard';
import SalesByMonthPanel from '../../components/dashboard/SalesByMonthPanel.vue';
import PlanFactDailyPanel from '../../components/plan-fact-daily/PlanFactDailyPanel.vue';
import TopPartnersPanel from '../../components/top-partners/TopPartnersPanel.vue';
import SalesConcentrationPanel from '../../components/dashboard/SalesConcentrationPanel.vue';
import OrderFrequencyPanel from '../../components/dashboard/OrderFrequencyPanel.vue';
import RecentOrdersTable from '../../components/dashboard/RecentOrdersTable.vue';
import ApprovalStatusList from '../../components/dashboard/ApprovalStatusList.vue';
import ExpiringDiscountsBanner from '../../components/dashboard/ExpiringDiscountsBanner.vue';
import QuickActionsPanel from '../../components/dashboard/QuickActionsPanel.vue';
import ActivityFeed from '../../components/dashboard/ActivityFeed.vue';
import ExchangeAttentionPanel from '../../components/dashboard/ExchangeAttentionPanel.vue';
import IntegrationInboxErrorsPanel from '../../components/dashboard/IntegrationInboxErrorsPanel.vue';
import ReservationReconciliationPanel from '../../components/dashboard/ReservationReconciliationPanel.vue';
import PaymentReconciliationPanel from '../../components/dashboard/PaymentReconciliationPanel.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const {
    data,
    failedSections,
    departmentName,
    expiringDiscounts,
    failedInboxEvents,
    failedInboxSummary,
    reservationIssues,
    paymentIssues,
    grantsError,
    inboxError,
    notificationsError,
    loading,
    load,
} = useDashboard();

const canSeeSales = computed(() => authStore.hasPermission('ReadOrder'));
const canManageStaff = computed(() => authStore.hasPermission('ManageAdministratorLifecycle'));
const failedSectionKeys = computed(() => Object.keys(failedSections.value) as DashboardSection[]);
const filterChips = computed<FilterChip[]>(() => [
    { key: 'all', label: t('dashboardParts.chips.all') },
    { key: 'in-progress', label: t('dashboardParts.chips.inProgress') },
    { key: 'awaiting-shipment', label: t('dashboardParts.chips.awaitingShipment') },
    { key: 'today', label: t('dashboardParts.chips.today') },
]);

const partners = computed(() => authStore.hasPermission('ReadPartners'));
const sectionName = (section: DashboardSection): string =>
    t(`dashboardParts.section.${section === 'clients' && partners.value ? 'partners' : section}`);
const sectionError = (section: DashboardSection): string =>
    t('dashboardParts.page.sectionFailed', {
        section: sectionName(section),
        reason: failedSections.value[section] ?? '',
    });
const activeFilter = ref('all');

const filteredOrders = computed(() => {
    if (!data.value) return [];
    const orders = data.value.recentOrders;
    const today = new Date().toDateString();
    const matched =
        activeFilter.value === 'in-progress'
            ? orders.filter(o => o.state === 'PaymentAuthorized')
            : activeFilter.value === 'awaiting-shipment'
              ? orders.filter(o => o.state === 'PaymentSettled')
              : activeFilter.value === 'today'
                ? orders.filter(
                      o => o.orderPlacedAt && new Date(o.orderPlacedAt).toDateString() === today,
                  )
                : orders;
    return matched.slice(0, 5);
});

const kpiCards = computed(() =>
    getDashboardKpiCards(
        authStore.roleCode,
        partners.value,
        authStore.hasPermission(REGISTRY_RIGHT),
    ).filter(
        card =>
            !(card.section in failedSections.value) &&
            (!data.value || (card.available?.(data.value) ?? true)),
    ),
);

const activityItems = computed(() =>
    data.value ? buildActivityFeed(data.value.recentOrders, data.value.recentApprovals) : [],
);

onMounted(load);
</script>

<template>
    <div class="dashboard">
        <div class="dashboard__header">
            <div class="dashboard__heading">
                <div class="dashboard__breadcrumb">{{ t('dashboardParts.page.breadcrumb') }}</div>
                <h1 class="dashboard__title">
                    {{ t('dashboardParts.page.welcome', { name: authStore.fullName }) }}
                </h1>
                <p class="dashboard__subtitle">
                    {{ t('dashboardParts.page.subtitle', { date: formatDate(new Date()) }) }}
                </p>
            </div>
            <div class="dashboard__context">
                <MvStatusBadge variant="info" clamp>{{
                    authStore.roleLabel ?? authStore.roleCode
                }}</MvStatusBadge>
                <MvStatusBadge v-if="departmentName" variant="neutral" clamp>{{
                    departmentName
                }}</MvStatusBadge>
            </div>
        </div>

        <div v-if="failedSectionKeys.length || grantsError" class="dashboard__errors">
            <MvBlockError
                v-for="section in failedSectionKeys"
                :key="section"
                :title="t('common.blockLoadFailed')"
                :message="sectionError(section)"
                :retry-label="t('common.retry')"
                :retrying="loading"
                @retry="load"
            />
            <MvBlockError
                v-if="grantsError"
                :title="t('common.blockLoadFailed')"
                :message="grantsError"
                :retry-label="t('common.retry')"
                :retrying="loading"
                @retry="load"
            />
        </div>
        <MvPanel v-if="!canSeeSales && !loading" :title="t('dashboardParts.page.staffOnlyTitle')">
            <p>{{ t('dashboardParts.page.staffOnlyHint') }}</p>
            <RouterLink v-if="canManageStaff" to="/settings/users">{{
                t('dashboardParts.page.staffOnlyLink')
            }}</RouterLink>
        </MvPanel>
        <ExpiringDiscountsBanner v-if="!grantsError" :discounts="expiringDiscounts" />

        <MvKpiCarousel v-if="data && kpiCards.length" class="dashboard__kpis">
            <MvKpiCard
                v-for="card in kpiCards"
                :key="card.key"
                :label="card.label"
                :value="card.value(data)"
                :caption="card.caption?.(data)"
                :to="card.to"
                :accent="card.accent"
            />
        </MvKpiCarousel>

        <div v-if="data" class="dashboard__grid">
            <div class="dashboard__left-stack">
                <SalesByMonthPanel />
                <PlanFactDailyPanel />
                <TopPartnersPanel />

                <SalesConcentrationPanel />
                <OrderFrequencyPanel />

                <MvPanel :title="t('dashboardParts.page.recentOrders')">
                    <template #header-actions>
                        <RouterLink to="/orders">{{ t('dashboardParts.page.viewAll') }}</RouterLink>
                    </template>
                    <template #subheader>
                        <MvFilterChips
                            :chips="filterChips"
                            :active="activeFilter"
                            @select="activeFilter = $event"
                        />
                    </template>
                    <MvBlockError
                        v-if="failedSections.orders"
                        :title="t('common.blockLoadFailed')"
                        :message="failedSections.orders ?? ''"
                    />
                    <RecentOrdersTable v-else :orders="filteredOrders" />
                </MvPanel>

                <MvPanel
                    v-if="data.workApprovalsAvailable || failedSections.approvals"
                    :title="t('dashboardParts.page.approvalRequests')"
                >
                    <template #header-actions>
                        <RouterLink to="/approvals">{{
                            t('dashboardParts.page.openSubmitted')
                        }}</RouterLink>
                    </template>
                    <MvBlockError
                        v-if="failedSections.approvals"
                        :title="t('common.blockLoadFailed')"
                        :message="failedSections.approvals ?? ''"
                    />
                    <ApprovalStatusList v-else :approvals="data.recentApprovals.slice(0, 5)" />
                </MvPanel>

                <MvPanel
                    v-if="
                        authStore.hasPermission('ReadExchangeHealth') ||
                        authStore.hasPermission('ManageErpIntegration')
                    "
                    :title="t('dashboardParts.exchangeAttention.title')"
                >
                    <ExchangeAttentionPanel />
                </MvPanel>

                <MvPanel
                    v-if="authStore.hasPermission('ManageAccessControl')"
                    :title="t('dashboardParts.page.inboxErrors')"
                >
                    <MvBlockError
                        v-if="inboxError"
                        :title="t('common.blockLoadFailed')"
                        :message="inboxError"
                    />
                    <IntegrationInboxErrorsPanel
                        v-else
                        :events="failedInboxEvents"
                        :summary="failedInboxSummary"
                    />
                </MvPanel>

                <MvPanel
                    v-if="authStore.hasPermission('ReadOrder')"
                    :title="t('dashboardParts.page.reservationReconciliation')"
                >
                    <MvBlockError
                        v-if="notificationsError"
                        :title="t('common.blockLoadFailed')"
                        :message="notificationsError"
                    />
                    <ReservationReconciliationPanel v-else :notifications="reservationIssues" />
                </MvPanel>

                <MvPanel
                    v-if="authStore.hasPermission('ReadPayment')"
                    :title="t('dashboardParts.page.paymentReconciliation')"
                >
                    <MvBlockError
                        v-if="notificationsError"
                        :title="t('common.blockLoadFailed')"
                        :message="notificationsError"
                    />
                    <PaymentReconciliationPanel v-else :notifications="paymentIssues" />
                </MvPanel>
            </div>

            <aside class="dashboard__right-stack">
                <MvPanel :title="t('dashboardParts.page.quickActions')">
                    <QuickActionsPanel />
                </MvPanel>

                <MvPanel :title="t('dashboardParts.page.activityFeed')">
                    <ActivityFeed :items="activityItems" :failed="failedSections" />
                </MvPanel>
            </aside>
        </div>
    </div>
</template>

<style scoped>
.dashboard__header {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px 20px;
    margin-bottom: 18px;
}

.dashboard__heading {
    flex: 1 1 260px;
    min-width: 0;
}

.dashboard__breadcrumb {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    margin-bottom: 6px;
}

.dashboard__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
    overflow-wrap: anywhere;
}

.dashboard__subtitle {
    margin: 8px 0 0;
    color: var(--el-text-color-secondary);
}

.dashboard__context {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: flex-end;
    min-width: 0;
    max-width: 100%;
}

.dashboard__errors {
    display: grid;
    gap: 8px;
    margin-bottom: 18px;
}

.dashboard__kpis {
    margin-bottom: 18px;
}

.dashboard__grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 340px;
    gap: 18px;
    align-items: start;
}

.dashboard__left-stack,
.dashboard__right-stack {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
    min-width: 0;
}

@media (max-width: 1200px) {
    .dashboard__grid {
        grid-template-columns: 1fr;
    }
}
</style>
