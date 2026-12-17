<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFilterChips } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import PlanCoverageSection from '../../components/territories/PlanCoverageSection.vue';
import { useTerritoryCoverage } from '../../composables/useTerritoryCoverage';
import CoverageCards from '../../components/territories/CoverageCards.vue';
import NoChannelsNotice from '../../components/territories/NoChannelsNotice.vue';
import { useHasActiveChannel } from '../../composables/useHasActiveChannel';
import UnassignedTable from '../../components/territories/UnassignedTable.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const coverage = useTerritoryCoverage();
const hasChannel = useHasActiveChannel();
const showList = computed(() => coverage.cards.value.length > 0);
</script>

<template>
    <div class="coverage-page">
        <div class="coverage-page__header">
            <div class="coverage-page__breadcrumb">{{ t('territories.coverage.breadcrumb') }}</div>
            <h1 class="coverage-page__title">
                {{ t('territories.coverage.title') }}
                <GlossaryHint term="territoryCoverage" />
            </h1>
        </div>
        <NoChannelsNotice v-if="hasChannel === false" />
        <template v-else>
            <CoverageCards
                :cards="coverage.cards.value"
                :failed="coverage.cardsFailed.value"
                @retry="coverage.reloadCards"
            />
            <h2 v-if="showList" class="coverage-page__subtitle">
                {{ t('territories.coverage.withoutTitle') }}
            </h2>
            <MvFilterChips
                v-if="coverage.channels.value.length > 1"
                :chips="coverage.channels.value.map(c => ({ key: c.id, label: c.name }))"
                :active="coverage.channelId.value"
                @select="coverage.channelId.value = $event"
            />
            <UnassignedTable
                v-if="showList"
                :coverage="coverage"
                :administrator-id="authStore.administrator?.id ?? 'anonymous'"
            />
            <PlanCoverageSection v-if="authStore.hasPermission('ReadSalesPlans')" type="primary" />
        </template>
    </div>
</template>

<style scoped>
.coverage-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.coverage-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.coverage-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.coverage-page__subtitle {
    margin: 8px 0 0;
    font-size: 18px;
}

@media (max-width: 800px) {
    .coverage-page__breadcrumb {
        display: none;
    }

    .coverage-page__title {
        font-size: 22px;
    }
}
</style>
