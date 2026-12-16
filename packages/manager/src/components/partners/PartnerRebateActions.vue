<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RebateAgreement } from '../../api/rebate';
import { newRebateAgreementLink, rebateAgreementLink } from '../../utils/relatedDocuments';
import RebateTransitionBar from '../commercial-terms/RebateTransitionBar.vue';

const props = defineProps<{
    partnerUuid: string;
    partnerId: string;
    agreement: RebateAgreement | null;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const canCreate = computed(() => props.agreement === null || props.agreement.status === 'ended');
const createLink = computed(() =>
    newRebateAgreementLink({ uuid: props.partnerUuid, id: props.partnerId }),
);
</script>

<template>
    <div class="rebate-card-actions">
        <RouterLink v-if="canCreate" class="rebate-card-actions__link" :to="createLink">{{
            t('partners.rebate.actions.create')
        }}</RouterLink>
        <RouterLink
            v-if="agreement"
            class="rebate-card-actions__link"
            :to="rebateAgreementLink(agreement.uuid)"
            >{{
                t(
                    agreement.status === 'draft'
                        ? 'partners.rebate.actions.edit'
                        : 'rebatePages.agreement.open',
                )
            }}</RouterLink
        >
        <RebateTransitionBar
            v-if="agreement"
            :uuid="agreement.uuid"
            :status="agreement.status"
            :partner-uuid="partnerUuid"
            @changed="emit('changed')"
        />
    </div>
</template>

<style scoped>
.rebate-card-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    margin: 12px 0;
}
</style>
