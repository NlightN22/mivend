<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvPanel } from '@mivend/ui-kit';
import PartnerCommitments from './PartnerCommitments.vue';
import PartnerCounterpartyFinance from './PartnerCounterpartyFinance.vue';
import PartnerCredit from './PartnerCredit.vue';
import PartnerRebate from './PartnerRebate.vue';

defineProps<{
    partnerId: string;
    partnerUuid: string;
    canReadCommitments: boolean;
    canReadRebate: boolean;
    canManageRebate: boolean;
}>();
const { t } = useI18n();
</script>

<template>
    <div class="finance-tab">
        <PartnerCredit :partner-id="partnerId" />
        <PartnerCounterpartyFinance :partner-id="partnerId" />
        <MvPanel :title="t('partners.view.finance.events.title')" data-testid="finance-events">
            <MvInDevelopment :badge="t('common.inDevelopment')" />
        </MvPanel>
        <PartnerCommitments v-if="canReadCommitments" :partner-id="partnerId" />
        <PartnerRebate
            v-if="canReadRebate"
            :partner-uuid="partnerUuid"
            :can-manage="canManageRebate"
        />
    </div>
</template>

<style scoped>
.finance-tab {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
</style>
