<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { useSalesPlanChangeAnswers } from '../../composables/useSalesPlanChangeAnswers';
import SalesPlanDismissedChanges from './SalesPlanDismissedChanges.vue';
import SalesPlanTransferChanges from './SalesPlanTransferChanges.vue';

const props = defineProps<{
    planId: string;
    writing: boolean;
    revision: unknown;
    policy: string | null;
}>();

const { t } = useI18n();
const state = useSalesPlanChangeAnswers(
    () => props.planId,
    () => props.revision,
);
// Like the range changes: pending transfers are for those who revise the plan or may answer them.
const showTransfers = computed(
    () =>
        state.transfers.value.length > 0 &&
        (props.writing || state.transfers.value.some(change => change.canDismiss)),
);
</script>

<template>
    <MvNotice v-if="state.failed.value" variant="warning">{{
        t('salesPlanChanges.loadFailed')
    }}</MvNotice>
    <SalesPlanTransferChanges
        v-if="showTransfers"
        :changes="state.transfers.value"
        :plan-id="planId"
        :policy="policy"
        @dismissed="state.reload"
    />
    <SalesPlanDismissedChanges
        v-if="state.dismissed.value.length"
        :changes="state.dismissed.value"
    />
</template>
