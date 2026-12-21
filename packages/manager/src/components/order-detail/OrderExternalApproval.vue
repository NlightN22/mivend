<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvStatusBadge, notify } from '@mivend/ui-kit';
import {
    approvalStateLabelKey,
    approvalHintKey,
    approvalReasonView,
    approvalStateVariant,
    isApprovalCardVisible,
    rejectedRequestReason,
} from '../../api/externalApprovalView';
import type { ExternalApprovalItem } from '../../api/externalApprovalList';
import { resendApprovalRequest } from '../../api/orderApprovalResend';
import { useAuthStore } from '../../stores/auth';
import OrderApprovalRequests from './OrderApprovalRequests.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const props = defineProps<{
    orderId: string;
    state: string | null;
    reason: string | null;
    detail: string | null;
    items: ExternalApprovalItem[];
    loadFailed?: boolean;
}>();
const emit = defineEmits<{ changed: []; retry: [] }>();
const failureKind = computed(
    () => props.items.find(item => item.state === 'failed')?.failureKind ?? null,
);
const visible = computed(
    () => isApprovalCardVisible(props.state) || props.items.length > 0 || props.loadFailed,
);
const requestFailed = computed(
    () => props.state === 'NEEDS_MANAGER_DECISION' && props.reason === 'REQUEST_FAILED',
);
const notAcceptedReason = computed(() =>
    requestFailed.value && failureKind.value === 'rejected-body'
        ? rejectedRequestReason(props.detail)
        : null,
);
const canResend = computed(() => authStore.hasPermission('ConfirmOrder'));
const resending = ref(false);

async function resend(): Promise<void> {
    resending.value = true;
    try {
        await resendApprovalRequest(props.orderId);
        notify(t('externalApprovals.order.resent'), 'success');
        emit('changed');
    } catch (e) {
        notify(e instanceof Error ? e.message : t('externalApprovals.order.resendFailed'), 'error');
    } finally {
        resending.value = false;
    }
}

const hintKey = computed(() =>
    requestFailed.value
        ? notAcceptedReason.value !== null
            ? 'externalApprovals.order.hintRequestRejected'
            : 'externalApprovals.order.hintRequestFailed'
        : approvalHintKey(props.state ?? ''),
);
const reasonView = computed(() => (props.reason ? approvalReasonView(props.reason) : null));
</script>

<template>
    <MvPanel v-if="visible" :title="t('externalApprovals.order.title')">
        <p v-if="isApprovalCardVisible(state)" class="external-approval">
            <MvStatusBadge :variant="approvalStateVariant(state ?? '')">{{
                t(approvalStateLabelKey(state ?? ''))
            }}</MvStatusBadge>
            <span class="external-approval__hint">{{ t(hintKey) }}</span>
        </p>
        <p v-if="loadFailed" class="external-approval__reason" role="alert">
            <span>{{ t('externalApprovals.order.requestsUnavailable') }}</span>
            <MvButton @click="emit('retry')">{{ t('externalApprovals.order.retry') }}</MvButton>
        </p>
        <OrderApprovalRequests :items="items" />
        <p v-if="reasonView" class="external-approval__reason">
            <span>
                <span class="external-approval__hint">{{
                    t('externalApprovals.order.reason')
                }}</span>
                {{ ' ' }}
                <template v-if="notAcceptedReason !== null">{{
                    t('externalApprovals.order.notAccepted', { reason: notAcceptedReason })
                }}</template>
                <template v-else>
                    {{ reasonView.key ? t(reasonView.key) : reasonView.text }}
                    <span v-if="detail" class="external-approval__hint">{{ detail }}</span>
                </template>
            </span>
        </p>
        <p v-if="requestFailed" class="external-approval__reason">
            <MvButton :disabled="resending || !canResend" @click="resend">{{
                t('externalApprovals.order.resend')
            }}</MvButton>
            <span v-if="!canResend" data-testid="resend-rights-note">{{
                t('orderDetail.rights.resend')
            }}</span>
        </p>
    </MvPanel>
</template>

<style scoped>
.external-approval,
.external-approval__reason {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
}

.external-approval__reason {
    margin-top: 8px;
}

.external-approval__hint {
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
</style>
