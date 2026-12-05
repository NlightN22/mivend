<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice } from '@mivend/ui-kit';
import { useSalesPlanCancellation } from '../../composables/useSalesPlanCancellation';

const MAX_REASON = 2000;

const props = defineProps<{
    planId: string;
    effectiveVersionId: string | null;
    // When the effective version was approved; a later approval makes a stale result old news.
    effectiveDecidedAt: string | null;
}>();
const emit = defineEmits<{ changed: [] }>();

const { t } = useI18n();
const cancellation = useSalesPlanCancellation(
    () => props.planId,
    () => props.effectiveVersionId,
);

// A finished request is told only while it still says something about the plan as it is now.
const shown = computed(() => {
    const row = cancellation.state.value?.cancellation;
    if (!row) return null;
    if (row.status === 'stale') {
        return (props.effectiveDecidedAt ?? '') > (row.decidedAt ?? '') ? null : row;
    }
    if (row.status === 'approved') return props.effectiveVersionId === null ? row : null;
    return row.versionId === props.effectiveVersionId ? row : null;
});
const noticeKey = computed(() => {
    const row = shown.value;
    if (!row) return '';
    const auto = row.status === 'approved' && row.auto;
    return `salesPlans.cancellation.${auto ? 'approvedAuto' : row.status}`;
});

const blocked = computed(
    () => cancellation.state.value?.blockedReason === 'PLAN_CANCEL_OPEN_REVISION',
);
const sendErrorKey = computed(() =>
    cancellation.sendErrorCode.value === 'PLAN_CANCEL_OPEN_REVISION'
        ? 'salesPlans.cancellation.openRevision'
        : 'salesPlans.cancellation.failed',
);

const open = ref(false);
const reason = ref('');
const missing = computed(() => reason.value.trim() === '');

async function confirm(): Promise<void> {
    if (missing.value) return;
    if (!(await cancellation.request(reason.value.trim()))) return;
    open.value = false;
    reason.value = '';
    emit('changed');
}
</script>

<template>
    <MvNotice v-if="cancellation.loadFailed.value" variant="warning">
        {{ t('salesPlans.cancellation.loadFailed') }}
        <MvButton variant="secondary" @click="cancellation.reload">{{
            t('salesPlans.cancellation.retry')
        }}</MvButton>
    </MvNotice>
    <MvNotice v-if="shown" :variant="shown.status === 'pending' ? 'info' : 'warning'">
        <div>{{ t(noticeKey, { number: shown.number }) }}</div>
        <div v-if="shown.reason">
            {{ t('salesPlans.cancellation.reasonLabel', { text: shown.reason }) }}
        </div>
        <div v-if="shown.comment && shown.status !== 'stale'">
            {{ t('salesPlans.cancellation.commentLabel', { text: shown.comment }) }}
        </div>
    </MvNotice>
    <MvNotice v-if="blocked" variant="info">{{
        t('salesPlans.cancellation.openRevision')
    }}</MvNotice>
    <div v-if="cancellation.state.value?.canCancel" class="sales-plan-cancellation">
        <MvButton variant="secondary" @click="open = true">{{
            t('salesPlans.cancellation.action')
        }}</MvButton>
    </div>

    <MvModal v-if="open" :title="t('salesPlans.cancellation.title')" @close="open = false">
        <p>{{ t('salesPlans.cancellation.note') }}</p>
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
.sales-plan-cancellation {
    display: flex;
    justify-content: flex-end;
}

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
