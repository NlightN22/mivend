<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvNotice, MvPageHeader, MvSkeleton } from '@mivend/ui-kit';
import { fetchManagerCard, type ManagerCard } from '../../api/managerCard';
import GlossaryHint from '../../components/GlossaryHint.vue';
import CustomersList from '../../components/customers/CustomersList.vue';
import OrderAnalyticsReport from '../../components/analytics/OrderAnalyticsReport.vue';
import OrdersList from '../../components/orders/OrdersList.vue';
import ManagerPartnersList from '../../components/team/ManagerPartnersList.vue';
import ManagerCardOverview from '../../components/team/ManagerCardOverview.vue';
import ManagerCardTabs from '../../components/team/ManagerCardTabs.vue';
import { useTabSync } from '../../composables/useTabSync';
import { useAuthStore } from '../../stores/auth';

const TABS = ['overview', 'partners', 'customers', 'orders', 'analytics'] as const;
type ManagerCardTab = (typeof TABS)[number];

const { t } = useI18n();
const route = useRoute();
const authStore = useAuthStore();
const { activeTab: requestedTab, selectTab } = useTabSync<ManagerCardTab>(TABS, 'overview');
// Without the partner right the manager's counterparties stay reachable, as on the counterparty card.
const clientsTab = computed<ManagerCardTab>(() =>
    authStore.hasPermission('ReadPartners') ? 'partners' : 'customers',
);
const tabs = computed(() =>
    TABS.filter(tab => {
        if (tab === 'analytics') return authStore.hasPermission('ReadAnalytics');
        return (tab !== 'partners' && tab !== 'customers') || tab === clientsTab.value;
    }),
);
const activeTab = computed<ManagerCardTab>(() => {
    const requested = ['partners', 'customers'].includes(requestedTab.value)
        ? clientsTab.value
        : requestedTab.value;
    return tabs.value.includes(requested) ? requested : 'overview';
});

const administratorId = computed(() => String(route.params.id));
const card = ref<ManagerCard | null>(null);
const loading = ref(true);
const failed = ref(false);
const lostAfterDays = ref(90);
let seq = 0;

async function load(): Promise<void> {
    const mine = (seq += 1);
    failed.value = false;
    try {
        const result = await fetchManagerCard(administratorId.value, lostAfterDays.value);
        if (mine === seq) card.value = result;
    } catch {
        if (mine === seq) failed.value = true;
    } finally {
        if (mine === seq) loading.value = false;
    }
}

watch([administratorId, lostAfterDays], load, { immediate: true });
</script>

<template>
    <div class="manager-card-page">
        <MvPageHeader
            :title="card?.administratorName ?? t('managerCard.page.breadcrumb')"
            :breadcrumbs="[{ label: t('managerCard.page.breadcrumb'), to: '/team' }]"
        >
            <template #hint><GlossaryHint term="team" /></template>
        </MvPageHeader>
        <div v-if="loading" class="manager-card-page__skeleton">
            <MvSkeleton v-for="i in 4" :key="i" height="84px" radius="12px" />
        </div>
        <MvErrorState
            :retry-label="t('common.retry')"
            v-else-if="failed"
            :title="t('managerCard.page.loadFailed')"
        />
        <MvNotice v-else-if="!card" variant="info">{{ t('managerCard.page.notFound') }}</MvNotice>
        <template v-else>
            <ManagerCardTabs
                :active="activeTab"
                :tabs="tabs"
                @select="selectTab($event as ManagerCardTab)"
            />
            <ManagerCardOverview
                v-if="activeTab === 'overview'"
                :card="card"
                :administrator-id="administratorId"
                @update:threshold="lostAfterDays = $event"
            />
            <ManagerPartnersList
                v-else-if="activeTab === 'partners'"
                :key="administratorId"
                :manager-id="administratorId"
            />
            <CustomersList
                v-else-if="activeTab === 'customers'"
                :fixed-filter="{ assignedManagerId: { eq: administratorId } }"
                url-prefix="customers."
            />
            <OrdersList
                v-else-if="activeTab === 'orders'"
                :manager-id="administratorId"
                url-prefix="orders."
            />
            <OrderAnalyticsReport
                v-else
                :fixed="{ administratorId }"
                dimension="CUSTOMER"
                hide-dimension
                url-prefix="analytics."
                storage-key="order-analytics:manager"
            />
        </template>
    </div>
</template>

<style scoped>
.manager-card-page__skeleton {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
}

@media (max-width: 800px) {
    .manager-card-page__skeleton {
        grid-template-columns: repeat(2, minmax(0, 1fr));
    }
}
</style>
