<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvSkeleton } from '@mivend/ui-kit';
import { useTabSync } from '../../composables/useTabSync';
import { useTerritoryCard } from '../../composables/useTerritoryCard';
import ManagerCardTabs from '../../components/team/ManagerCardTabs.vue';
import TerritoryAssigneesTab from '../../components/territories/TerritoryAssigneesTab.vue';
import TerritoryHeader from '../../components/territories/TerritoryHeader.vue';
import { useAuthStore } from '../../stores/auth';
import TerritoryMembersTab from '../../components/territories/TerritoryMembersTab.vue';
import TerritoryRangeTab from '../../components/territories/TerritoryRangeTab.vue';
import TerritoryTransfersTab from '../../components/territories/TerritoryTransfersTab.vue';

const TerritoryProductTransferForm = defineAsyncComponent(
    () => import('../../components/territories/TerritoryProductTransferForm.vue'),
);

const TerritoryJournalTab = defineAsyncComponent(
    () => import('../../components/territories/TerritoryJournalTab.vue'),
);

const TerritoryPlanTab = defineAsyncComponent(
    () => import('../../components/territories/TerritoryPlanTab.vue'),
);

const ALL_TABS = ['members', 'range', 'transfers', 'assignees', 'plan', 'journal'] as const;
type Tab = (typeof ALL_TABS)[number];

const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.id));
const card = useTerritoryCard(id);
const authStore = useAuthStore();
const tabs = computed(() =>
    ALL_TABS.filter(tab => {
        const isProduct = card.territory.value?.type === 'product';
        if (tab === 'range') return isProduct;
        if (tab === 'plan') return authStore.hasPermission('ReadSalesPlans');
        if (tab === 'journal') return authStore.hasPermission('ReadChangeJournal');
        return true;
    }),
);
const { activeTab, selectTab } = useTabSync<Tab>(ALL_TABS, 'members');
const transferring = ref(false);
watch([id, activeTab], () => (transferring.value = false));
function transferred(): void {
    transferring.value = false;
    selectTab('transfers');
    void card.reload();
}
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="card.failed.value"
        :title="t('territories.card.loadFailedTitle')"
        :message="t('territories.card.loadFailedMessage')"
        @retry="card.reload"
    />
    <MvSkeleton v-else-if="card.loading.value && !card.territory.value" />
    <div v-else-if="!card.territory.value">
        <h1>{{ t('territories.card.notFound') }}</h1>
        <RouterLink to="/territories">{{ t('territories.card.back') }}</RouterLink>
    </div>
    <div v-else>
        <TerritoryHeader :territory="card.territory.value" @changed="card.reload" />
        <ManagerCardTabs
            :active="activeTab"
            :tabs="tabs"
            label-prefix="territories.tabs"
            @select="selectTab($event as Tab)"
        />
        <TerritoryMembersTab
            v-if="activeTab === 'members'"
            :territory-id="id"
            :channel-id="card.territory.value.channelId"
            :can-edit="card.territory.value.canEdit"
            :territory-type="card.territory.value.type"
            @changed="card.reload"
        />
        <TerritoryProductTransferForm
            v-else-if="activeTab === 'range' && tabs.includes('range') && transferring"
            :territory-id="id"
            :channel-id="card.territory.value.channelId"
            @close="transferring = false"
            @done="transferred"
        />
        <TerritoryRangeTab
            v-else-if="activeTab === 'range' && tabs.includes('range')"
            :subject="{ kind: 'territory', id }"
            :can-edit="card.territory.value.canEdit"
            :can-transfer="card.territory.value.canEdit && card.territory.value.status === 'active'"
            @transfer="transferring = true"
        />
        <TerritoryTransfersTab
            v-else-if="activeTab === 'transfers' && tabs.includes('transfers')"
            :territory-id="id"
            :can-edit="card.territory.value.canEdit"
            :territory-type="card.territory.value.type"
            @changed="card.reload"
        />
        <TerritoryAssigneesTab
            v-else-if="activeTab === 'assignees'"
            :territory-id="id"
            :can-edit="card.territory.value.canEdit"
            @changed="card.reload"
        />
        <TerritoryPlanTab
            v-else-if="activeTab === 'plan' && tabs.includes('plan')"
            :territory-id="id"
        />
        <TerritoryJournalTab
            v-else-if="activeTab === 'journal' && tabs.includes('journal')"
            :territory-id="id"
        />
    </div>
</template>
