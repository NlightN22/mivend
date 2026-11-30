<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { MvErrorState, MvSkeleton } from '@mivend/ui-kit';
import { useTabSync } from '../../composables/useTabSync';
import { useTerritoryCard } from '../../composables/useTerritoryCard';
import ManagerCardTabs from '../../components/team/ManagerCardTabs.vue';
import TerritoryAssigneesTab from '../../components/territories/TerritoryAssigneesTab.vue';
import TerritoryHeader from '../../components/territories/TerritoryHeader.vue';
import TerritoryMembersTab from '../../components/territories/TerritoryMembersTab.vue';

const TABS = ['members', 'assignees'] as const;

const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.id));
const card = useTerritoryCard(id);
const { activeTab, selectTab } = useTabSync<(typeof TABS)[number]>(TABS, 'members');
</script>

<template>
    <MvErrorState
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
        <TerritoryHeader :territory="card.territory.value" />
        <ManagerCardTabs
            :active="activeTab"
            :tabs="TABS"
            label-prefix="territories.tabs"
            @select="selectTab($event as (typeof TABS)[number])"
        />
        <TerritoryMembersTab
            v-if="activeTab === 'members'"
            :territory-id="id"
            :can-edit="card.territory.value.canEdit"
            @changed="card.reload"
        />
        <TerritoryAssigneesTab
            v-else
            :territory-id="id"
            :can-edit="card.territory.value.canEdit"
            @changed="card.reload"
        />
    </div>
</template>
