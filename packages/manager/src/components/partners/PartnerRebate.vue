<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvPanel, MvSkeleton } from '@mivend/ui-kit';
import { usePartnerRebate } from '../../composables/usePartnerRebate';
import { isOpenAgreement } from '../../utils/partnerRebateCard';
import PartnerRebateActions from './PartnerRebateActions.vue';
import PartnerRebateAgreement from './PartnerRebateAgreement.vue';
import PartnerRebateAvailable from './PartnerRebateAvailable.vue';
import PartnerRebateCounters from './PartnerRebateCounters.vue';
import PartnerRebateHistory from './PartnerRebateHistory.vue';
import PartnerRebateOverlaps from './PartnerRebateOverlaps.vue';
import PartnerRebatePrograms from './PartnerRebatePrograms.vue';

const props = defineProps<{
    partnerUuid: string;
    partnerId: string;
    canManage: boolean;
    canManagePrograms: boolean;
}>();
const { t } = useI18n();
const { card, loading, failed, reload } = usePartnerRebate(toRef(props, 'partnerUuid'));
const open = computed(
    () => card.value?.agreements.filter(a => isOpenAgreement(a.agreement.status)) ?? [],
);
</script>

<template>
    <MvSkeleton v-if="loading && !card" />
    <MvErrorState
        v-else-if="failed"
        :retry-label="t('common.retry')"
        :title="t('partners.rebate.loadFailedTitle')"
        :message="t('partners.rebate.loadFailedMessage')"
        @retry="reload"
    />
    <MvPanel v-else-if="card" data-testid="partner-rebate">
        <h2 class="partner-rebate__title">{{ t('partners.rebate.title') }}</h2>
        <PartnerRebateActions
            v-if="canManage"
            :partner-uuid="partnerUuid"
            :partner-id="partnerId"
            :agreement="null"
        />
        <PartnerRebateCounters :card="card" />
        <h3 class="partner-rebate__sub">{{ t('partners.rebate.sections.agreements') }}</h3>
        <p
            v-if="open.length === 0"
            class="partner-rebate__empty"
            data-testid="partner-rebate-empty"
        >
            {{ t('partners.rebate.none') }}
        </p>
        <PartnerRebateAgreement
            v-for="item in open"
            :key="item.agreement.uuid"
            :item="item"
            :partner-uuid="partnerUuid"
            :partner-id="partnerId"
            :can-manage="canManage"
            @changed="reload"
        />
        <h3 class="partner-rebate__sub">{{ t('partners.rebate.sections.programs') }}</h3>
        <PartnerRebatePrograms :programs="card.programs" />
        <h3 class="partner-rebate__sub">{{ t('partners.rebate.sections.available') }}</h3>
        <PartnerRebateAvailable
            :programs="card.availablePrograms"
            :partner-uuid="partnerUuid"
            :partner-id="partnerId"
            :can-manage="canManagePrograms"
            @joined="reload"
        />
        <PartnerRebateOverlaps :partner-uuid="partnerUuid" />
        <PartnerRebateHistory :card="card" />
    </MvPanel>
</template>

<style scoped>
.partner-rebate__title {
    margin: 0 0 12px;
    font-size: 18px;
}

.partner-rebate__sub {
    margin: 20px 0 8px;
    font-size: 14px;
}

.partner-rebate__empty {
    margin: 8px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
