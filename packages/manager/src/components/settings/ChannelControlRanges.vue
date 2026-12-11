<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvPanel } from '@mivend/ui-kit';
import { fetchSalesChannels, type SalesChannel } from '../../api/salesChannels';
import TerritoryRangeTab from '../territories/TerritoryRangeTab.vue';

const { t } = useI18n();
const channels = ref<SalesChannel[]>([]);
const failed = ref(false);

onMounted(async () => {
    try {
        channels.value = await fetchSalesChannels({ activeOnly: true });
    } catch (e) {
        console.warn('[sales-channels] could not load the channels:', e);
        failed.value = true;
    }
});
</script>

<template>
    <section class="channel-control">
        <h2 class="channel-control__title">{{ t('territoryProduct.control.title') }}</h2>
        <p class="channel-control__hint">{{ t('territoryProduct.control.hint') }}</p>
        <MvErrorState
            :retry-label="t('common.retry')"
            v-if="failed"
            :title="t('salesChannels.loadFailedTitle')"
            :message="t('salesChannels.loadFailedMessage')"
        />
        <MvPanel v-for="channel in channels" :key="channel.id">
            <h3 class="channel-control__channel">{{ channel.name }}</h3>
            <TerritoryRangeTab :subject="{ kind: 'channel', id: channel.id }" :can-edit="true" />
        </MvPanel>
    </section>
</template>

<style scoped>
.channel-control {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 28px;
}

.channel-control__title {
    margin: 0;
    font-size: 18px;
}

.channel-control__channel {
    margin: 0 0 10px;
    font-size: 16px;
}

.channel-control__hint {
    margin: 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
