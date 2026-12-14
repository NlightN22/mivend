<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvPanel } from '@mivend/ui-kit';
import PartnerCommitmentsPanel from './commitment/PartnerCommitmentsPanel.vue';
import PartnerCommitments from './PartnerCommitments.vue';
import PartnerCounterpartyFinance from './PartnerCounterpartyFinance.vue';
import PartnerCredit from './PartnerCredit.vue';
import PartnerRebate from './PartnerRebate.vue';
import PartnerTerms from './PartnerTerms.vue';
import { useAuthStore } from '../../stores/auth';

defineProps<{
    partnerId: string;
    partnerUuid: string;
    partnerName: string;
    canReadCommitments: boolean;
    canReadRebate: boolean;
    canManageRebate: boolean;
    canManagePrograms: boolean;
    // The partner is seen only through visible counterparties: no partner-wide figures.
    limitedView?: boolean;
}>();
const { t } = useI18n();
const auth = useAuthStore();
const canReadTerms = computed(() => auth.hasPermission('ReadCatalog'));
</script>

<template>
    <div class="finance-tab">
        <PartnerCredit v-if="!limitedView" :partner-id="partnerId" />
        <PartnerCounterpartyFinance :partner-id="partnerId" />
        <MvPanel :title="t('partners.view.finance.events.title')" data-testid="finance-events">
            <MvInDevelopment :badge="t('common.inDevelopment')" />
        </MvPanel>
        <PartnerCommitmentsPanel
            v-if="canReadCommitments && !limitedView"
            :partner-id="partnerId"
        />
        <PartnerCommitments v-if="canReadCommitments" :partner-id="partnerId" />
        <PartnerRebate
            v-if="canReadRebate"
            :partner-uuid="partnerUuid"
            :partner-id="partnerId"
            :can-manage="canManageRebate"
            :can-manage-programs="canManagePrograms"
        />
        <PartnerTerms v-if="canReadTerms" :partner-id="partnerId" :partner-name="partnerName" />
    </div>
</template>

<style scoped>
.finance-tab {
    display: flex;
    flex-direction: column;
    gap: 16px;
}
</style>
