<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvNotice, MvPagination } from '@mivend/ui-kit';
import { usePartnerStructureLog } from '../../composables/usePartnerStructureLog';
import PartnerEventTimeline from './PartnerEventTimeline.vue';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const log = usePartnerStructureLog(toRef(props, 'partnerId'));
</script>

<template>
    <section>
        <h3 class="structure-log__title">{{ t('partners.structure.log.title') }}</h3>
        <MvNotice v-if="log.failed.value" variant="warning">{{
            t('partners.structure.log.loadFailed')
        }}</MvNotice>
        <p v-else-if="!log.loading.value && !log.items.value.length" class="structure-log__empty">
            {{ t('partners.structure.log.empty') }}
        </p>
        <PartnerEventTimeline
            v-else
            detailed
            :entries="log.items.value"
            :actors="log.actors.value"
        />
        <MvPagination
            v-if="log.totalItems.value > log.pageSize"
            v-model:page="log.page.value"
            :page-size="log.pageSize"
            :total="log.totalItems.value"
        />
        <p class="structure-log__empty" data-testid="history-other-events">
            {{ t('partners.view.history.other') }}
            <MvInDevelopment :badge="t('common.inDevelopment')" placeholder="" />
        </p>
    </section>
</template>

<style scoped>
.structure-log__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.structure-log__empty {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0;
}
</style>
