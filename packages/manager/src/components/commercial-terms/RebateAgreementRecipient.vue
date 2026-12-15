<script setup lang="ts">
import { MvNotice } from '@mivend/ui-kit';
import type { RebateAgreement } from '../../api/rebate';
import { setAgreementRecipient } from '../../api/rebateParties';
import { useRebatePartyAction } from '../../composables/useRebatePartyAction';
import RebateRecipient from './RebateRecipient.vue';

const props = defineProps<{ agreement: RebateAgreement; canManage: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { busy, failure, run } = useRebatePartyAction();

const choose = (counterpartyId: string): Promise<void> =>
    run(async () => {
        await setAgreementRecipient(props.agreement.uuid, counterpartyId);
        emit('changed');
    });
</script>

<template>
    <RebateRecipient
        :partner-id="agreement.partnerId"
        :recipient="agreement.recipient"
        :editable="canManage && agreement.status === 'draft'"
        :busy="busy"
        @choose="choose"
    />
    <MvNotice v-if="failure" variant="warning">{{ failure }}</MvNotice>
</template>
