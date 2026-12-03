<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvStatusBadge, notify } from '@mivend/ui-kit';
import {
    approvalStateLabelKey,
    approvalHintKey,
    approvalReasonView,
    approvalStateVariant,
    creditTriggerLabelKeys,
    isApprovalCardVisible,
    isDiscountApprovalReason,
    isFloorApprovalReason,
    rejectedRequestReason,
} from '../../api/externalApprovalView';
import { fetchOrderApprovalItem } from '../../api/externalApprovalList';
import { resendApprovalRequest } from '../../api/orderApprovalResend';
import { useAuthStore } from '../../stores/auth';
import ApprovalServiceLink from '../approvals/ApprovalServiceLink.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const props = defineProps<{
    orderId: string;
    state: string | null;
    reason: string | null;
    detail: string | null;
}>();
const emit = defineEmits<{ changed: [] }>();
const approvalUrl = ref<string | null>(null);
const failureKind = ref<string | null>(null);
const triggerKeys = ref<string[]>([]);
watch(
    () => [props.orderId, props.state] as const,
    async ([orderId, state]) => {
        const item = isApprovalCardVisible(state) ? await fetchOrderApprovalItem(orderId) : null;
        approvalUrl.value = item?.approvalUrl ?? null;
        failureKind.value = item?.failureKind ?? null;
        triggerKeys.value = creditTriggerLabelKeys(item?.creditTriggers);
    },
    { immediate: true },
);
const requestFailed = computed(
    () => props.state === 'NEEDS_MANAGER_DECISION' && props.reason === 'REQUEST_FAILED',
);
const notAcceptedReason = computed(() =>
    requestFailed.value && failureKind.value === 'rejected-body'
        ? rejectedRequestReason(props.detail)
        : null,
);
const canResend = computed(() => requestFailed.value && authStore.hasPermission('ConfirmOrder'));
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
    <MvPanel v-if="isApprovalCardVisible(state)" :title="t('externalApprovals.order.title')">
        <p class="external-approval">
            <MvStatusBadge :variant="approvalStateVariant(state ?? '')">{{
                t(approvalStateLabelKey(state ?? ''))
            }}</MvStatusBadge>
            <span class="external-approval__hint">{{ t(hintKey) }}</span>
        </p>
        <p v-if="isFloorApprovalReason(reason)" class="external-approval__reason">
            <span class="external-approval__hint">{{ t('externalApprovals.order.kind') }}</span>
            {{ t('externalApprovals.order.kindFloor') }}
        </p>
        <p v-if="isDiscountApprovalReason(reason)" class="external-approval__reason">
            <span class="external-approval__hint">{{ t('externalApprovals.order.kind') }}</span>
            {{ t('externalApprovals.order.kindDiscount') }}
        </p>
        <p v-if="triggerKeys.length" class="external-approval__reason">
            <span class="external-approval__hint">{{ t('externalApprovals.order.control') }}</span>
            {{ triggerKeys.map(key => t(key)).join(' + ') }}
        </p>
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
        <p v-if="canResend" class="external-approval__reason">
            <MvButton :disabled="resending" @click="resend">{{
                t('externalApprovals.order.resend')
            }}</MvButton>
        </p>
        <p v-if="approvalUrl" class="external-approval__reason">
            <ApprovalServiceLink :url="approvalUrl" />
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
