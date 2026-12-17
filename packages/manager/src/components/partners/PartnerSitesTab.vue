<script setup lang="ts">
import { toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import GlossaryHint from '../GlossaryHint.vue';
import { MvNotice } from '@mivend/ui-kit';
import { usePartnerSiteCounts } from '../../composables/usePartnerSiteCounts';
import PartnerSites from './PartnerSites.vue';
import PartnerSitesSummary from './PartnerSitesSummary.vue';

const props = defineProps<{ partnerId: string; canEdit: boolean }>();
const { t } = useI18n();
const site = usePartnerSiteCounts(toRef(props, 'partnerId'));
</script>

<template>
    <div class="sites-tab">
        <PartnerSitesSummary :counts="site.counts.value" :failed="site.failed.value" />
        <PartnerSites :partner-id="partnerId" :can-edit="canEdit" @changed="site.reload()" />
        <MvNotice variant="info">
            <strong>{{ t('partners.view.sites.about.title') }}.</strong>
            <GlossaryHint term="site" />
            {{ t('partners.view.sites.about.text') }}
        </MvNotice>
    </div>
</template>

<style scoped>
.sites-tab {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
</style>
