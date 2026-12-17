<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import SalesChannelsTable from '../../components/settings/SalesChannelsTable.vue';
import ChannelControlRanges from '../../components/settings/ChannelControlRanges.vue';
import TerritoryControlPanel from '../../components/settings/TerritoryControlPanel.vue';

const { t } = useI18n();
const canManage = computed(() => useAuthStore().hasPermission('ManageSalesChannels'));
</script>

<template>
    <div v-if="!canManage" class="sales-channels-page">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <div v-else class="sales-channels-page">
        <h1 class="sales-channels-page__title">
            {{ t('salesChannels.title') }}
            <GlossaryHint term="salesChannel" />
        </h1>
        <p class="sales-channels-page__hint">{{ t('salesChannels.hint') }}</p>
        <SalesChannelsTable />
        <TerritoryControlPanel />
        <ChannelControlRanges />
    </div>
</template>

<style scoped>
.sales-channels-page__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.sales-channels-page__hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
