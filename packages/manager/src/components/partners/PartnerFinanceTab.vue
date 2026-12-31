<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvInDevelopment, MvNotice, MvPanel } from '@mivend/ui-kit';
import PartnerCommitmentsPanel from './commitment/PartnerCommitmentsPanel.vue';
import PartnerCommitments from './PartnerCommitments.vue';
import PartnerCounterpartyFinance from './PartnerCounterpartyFinance.vue';
import EquipmentBlockPanel from '../contracts/EquipmentBlockPanel.vue';
import PartnerCredit from './PartnerCredit.vue';
import PartnerReceivables from './PartnerReceivables.vue';
import PartnerRebate from './PartnerRebate.vue';
import PartnerTerms from './PartnerTerms.vue';
import { fetchPartnerEquipmentBlocks } from '../../api/contractEquipment';
import { useEquipmentBlocks } from '../../composables/useEquipmentBlocks';
import { usePartnerFinance } from '../../composables/usePartnerFinance';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{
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
const canReadCredit = computed(() => auth.hasPermission('ReadCounterpartyCredit'));
const finance = usePartnerFinance(toRef(props, 'partnerId'), canReadCredit);
const equipmentState = useEquipmentBlocks(
    () => (canReadCredit.value && !props.limitedView ? props.partnerId : null),
    fetchPartnerEquipmentBlocks,
);
</script>

<template>
    <div class="finance-tab">
        <PartnerCredit v-if="!limitedView" :partner-id="partnerId" />
        <EquipmentBlockPanel
            :blocks="equipmentState.blocks.value"
            :failed="equipmentState.failed.value"
        />
        <template v-if="canReadCredit">
            <PartnerReceivables v-if="!limitedView" :state="finance" :partner-id="partnerId" />
            <PartnerCounterpartyFinance :partner-id="partnerId" :state="finance" />
        </template>
        <MvNotice v-else variant="info">{{
            t('partners.view.finance.receivables.needsRight')
        }}</MvNotice>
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
