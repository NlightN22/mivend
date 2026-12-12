<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RouteLocationRaw } from 'vue-router';
import { MvPanel } from '@mivend/ui-kit';
import { usePartnerStructureLog } from '../../composables/usePartnerStructureLog';
import PartnerEventTimeline from './PartnerEventTimeline.vue';

const SHOWN = 4;
const props = defineProps<{
    partnerId: string;
    historyLink: RouteLocationRaw;
    title?: string;
}>();
const { t } = useI18n();
const log = usePartnerStructureLog(toRef(props, 'partnerId'), SHOWN);
</script>

<template>
    <MvPanel
        :title="title ?? t('partners.view.overview.events.title')"
        data-testid="partner-overview-events"
    >
        <template #header-actions>
            <RouterLink :to="historyLink" class="overview-events__all">{{
                t('partners.view.overview.events.all')
            }}</RouterLink>
        </template>
        <p v-if="log.failed.value" class="overview-events__hint">
            {{ t('partners.view.overview.events.loadFailed') }}
        </p>
        <p v-else-if="!log.loading.value && !log.items.value.length" class="overview-events__hint">
            {{ t('partners.view.overview.events.empty') }}
        </p>
        <PartnerEventTimeline v-else :entries="log.items.value" :actors="log.actors.value" />
    </MvPanel>
</template>

<style scoped>
.overview-events__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.overview-events__all {
    color: var(--el-color-primary);
    text-decoration: none;
}
</style>
