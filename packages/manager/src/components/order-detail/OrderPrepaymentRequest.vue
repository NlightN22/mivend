<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvStatusBadge, notify } from '@mivend/ui-kit';
import {
    fetchPrepaymentApproval,
    isPrepaymentRequestShown,
    prepaymentStateKey,
    prepaymentStateVariant,
    requestPrepaymentApproval,
} from '../../api/orderPrepaymentApproval';
import type { PrepaymentApproval } from '../../api/orderPrepaymentApproval';
import { useAuthStore } from '../../stores/auth';

const { t } = useI18n();
const authStore = useAuthStore();
const props = defineProps<{ orderId: string; approvalState: string | null }>();
const emit = defineEmits<{ changed: [] }>();
const view = ref<PrepaymentApproval | null>(null);
const saving = ref(false);

async function load(): Promise<void> {
    try {
        view.value = await fetchPrepaymentApproval(props.orderId);
    } catch {
        view.value = null;
    }
}
watch(() => [props.orderId, props.approvalState] as const, load, { immediate: true });

const canConfirm = computed(() => authStore.hasPermission('ConfirmOrder'));
const showButton = computed(() => isPrepaymentRequestShown(view.value));
const stateKey = computed(() => prepaymentStateKey(view.value?.state ?? null));

async function request(): Promise<void> {
    saving.value = true;
    try {
        view.value = await requestPrepaymentApproval(props.orderId);
        notify(t('externalApprovals.prepayment.requested'), 'success');
        emit('changed');
    } catch (e) {
        notify(e instanceof Error ? e.message : t('externalApprovals.prepayment.failed'), 'error');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvPanel v-if="showButton || stateKey" :title="t('externalApprovals.prepayment.title')">
        <p v-if="stateKey" class="prepayment">
            <MvStatusBadge :variant="prepaymentStateVariant(view?.state ?? null)">{{
                t(stateKey)
            }}</MvStatusBadge>
        </p>
        <template v-else>
            <p class="prepayment__hint">{{ t('externalApprovals.prepayment.hint') }}</p>
            <MvButton :disabled="saving || !canConfirm" @click="request">{{
                t('externalApprovals.prepayment.request')
            }}</MvButton>
            <p v-if="!canConfirm" class="prepayment__hint" data-testid="prepayment-rights-note">
                {{ t('orderDetail.rights.credit') }}
            </p>
        </template>
    </MvPanel>
</template>

<style scoped>
.prepayment,
.prepayment__hint {
    margin: 0 0 8px;
    font-size: 14px;
}

.prepayment__hint {
    color: var(--el-text-color-secondary);
}
</style>
