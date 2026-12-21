<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { RebateAgreement } from '../../api/rebate';
import { requestRecipientChange, setAgreementRecipient } from '../../api/rebateParties';
import { useRebatePartyAction } from '../../composables/useRebatePartyAction';
import RebateRecipient from './RebateRecipient.vue';

const props = defineProps<{ agreement: RebateAgreement; canManage: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { busy, failure, run } = useRebatePartyAction();
const { t } = useI18n();
const filed = computed(() => ['active', 'suspended', 'ended'].includes(props.agreement.status));
const editable = computed(
    () =>
        props.canManage &&
        (props.agreement.status === 'draft' ||
            (filed.value && !props.agreement.recipientChangePending)),
);

const choose = (counterpartyId: string): Promise<void> =>
    run(async () => {
        const send = filed.value ? requestRecipientChange : setAgreementRecipient;
        await send(props.agreement.uuid, counterpartyId);
        emit('changed');
    });
</script>

<template>
    <RebateRecipient
        :partner-id="agreement.partnerId"
        :recipient="agreement.recipient"
        :editable="editable"
        :busy="busy"
        @choose="choose"
    />
    <MvNotice v-if="agreement.recipientChangePending" variant="info">{{
        t('rebatePages.version.recipientPending')
    }}</MvNotice>
    <p v-else-if="filed && canManage" class="rebate-recipient-hint">
        {{ t('rebatePages.version.recipientHint') }}
    </p>
    <MvNotice v-if="failure" variant="warning">{{ failure }}</MvNotice>
</template>

<style scoped>
.rebate-recipient-hint {
    margin: 4px 0;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
