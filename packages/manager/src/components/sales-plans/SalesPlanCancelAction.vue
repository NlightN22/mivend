<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice } from '@mivend/ui-kit';
import type { SalesPlanCancellationForm } from '../../composables/useSalesPlanCancellation';

const MAX_REASON = 2000;

const props = defineProps<{ cancellation: SalesPlanCancellationForm }>();
const emit = defineEmits<{ changed: [] }>();

const { t } = useI18n();
const open = ref(false);
const reason = ref('');
const missing = computed(() => reason.value.trim() === '');
// A blocked cancellation keeps its button, disabled; the header notice says why.
const blocked = computed(() => props.cancellation.state.value?.blockedReason != null);
const ended = computed(() => props.cancellation.state.value?.periodEnded === true);
const SEND_ERRORS: Record<string, string> = {
    PLAN_CANCEL_OPEN_REVISION: 'salesPlans.cancellation.openRevision',
    PLAN_CANCEL_ENDED_DIRECTOR_ONLY: 'salesPlans.cancellation.endedDirectorOnly',
    DISTRIBUTION_PLAN_NO_ORGANIZATION: 'salesKpis.distributionNoOrganization',
};
const sendErrorKey = computed(
    () =>
        SEND_ERRORS[props.cancellation.sendErrorCode.value ?? ''] ??
        'salesPlans.cancellation.failed',
);

async function confirm(): Promise<void> {
    if (missing.value) return;
    if (!(await props.cancellation.request(reason.value.trim()))) return;
    open.value = false;
    reason.value = '';
    emit('changed');
}
</script>

<template>
    <MvButton
        v-if="cancellation.state.value?.canCancel || blocked"
        variant="secondary"
        :disabled="blocked"
        @click="open = true"
        >{{ t('salesPlans.cancellation.action') }}</MvButton
    >

    <MvModal v-if="open" :title="t('salesPlans.cancellation.title')" @close="open = false">
        <p>{{ t('salesPlans.cancellation.note') }}</p>
        <MvNotice v-if="ended" variant="warning">{{
            t('salesPlans.cancellation.endedWarning')
        }}</MvNotice>
        <MvFormField :label="t('salesPlans.cancellation.reason')" required>
            <textarea
                v-model="reason"
                class="sales-plan-cancellation__reason"
                rows="4"
                :maxlength="MAX_REASON"
                :aria-label="t('salesPlans.cancellation.reason')"
            />
        </MvFormField>
        <p v-if="missing">{{ t('salesPlans.cancellation.reasonRequired') }}</p>
        <MvNotice v-if="cancellation.sendFailed.value" variant="warning">{{
            t(sendErrorKey)
        }}</MvNotice>
        <div class="sales-plan-cancellation__actions">
            <MvButton variant="secondary" @click="open = false">{{ t('common.cancel') }}</MvButton>
            <MvButton :disabled="missing" :loading="cancellation.sending.value" @click="confirm">{{
                t('salesPlans.cancellation.confirm')
            }}</MvButton>
        </div>
    </MvModal>
</template>

<style scoped>
.sales-plan-cancellation__reason {
    width: 100%;
    box-sizing: border-box;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    font-family: inherit;
    font-size: 14px;
    color: var(--el-text-color-primary);
    background: var(--el-bg-color);
}

.sales-plan-cancellation__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 16px;
}
</style>
