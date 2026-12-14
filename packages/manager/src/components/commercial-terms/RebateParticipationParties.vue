<script setup lang="ts">
import { ref, watch } from 'vue';
import { MvNotice } from '@mivend/ui-kit';
import type { RebateProgramParticipation } from '../../api/rebateProgram';
import { publishParticipation, setParticipationRecipient } from '../../api/rebateParties';
import { useRebatePartyAction } from '../../composables/useRebatePartyAction';
import RebatePublication from './RebatePublication.vue';
import RebateRecipient from './RebateRecipient.vue';

const props = defineProps<{ participation: RebateProgramParticipation; canManage: boolean }>();
const recipient = ref(props.participation.recipient);
const published = ref(props.participation.publishedToClient);
watch(
    () => props.participation,
    next => {
        recipient.value = next.recipient;
        published.value = next.publishedToClient;
    },
);
const { busy, failure, run } = useRebatePartyAction();

const choose = (counterpartyId: string): Promise<void> =>
    run(async () => {
        const { programUuid, partnerUuid } = props.participation;
        recipient.value = await setParticipationRecipient(programUuid, partnerUuid, counterpartyId);
    });
const save = (value: boolean): Promise<boolean> =>
    publishParticipation(props.participation.programUuid, props.participation.partnerUuid, value);
</script>

<template>
    <RebateRecipient
        :partner-id="participation.partnerId"
        :recipient="recipient"
        :editable="canManage"
        :busy="busy"
        @choose="choose"
    />
    <MvNotice v-if="failure" variant="warning">{{ failure }}</MvNotice>
    <RebatePublication
        :published="published"
        :can-change="canManage"
        :save="save"
        @changed="published = $event"
    />
</template>
