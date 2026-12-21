<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvActionMenu, MvButton, MvModal, MvNotice, MvPopover } from '@mivend/ui-kit';
import type { RelatedDocument } from '../../api/orderDetail';
import type { OrderHeaderCommands } from '../../composables/useOrderHeaderCommands';
import type { useReservationActions } from '../../composables/useReservationActions';
import OrderConfirmForm from './OrderConfirmForm.vue';
import OrderConfirmHint from './OrderConfirmHint.vue';
import OrderDocumentsModal from './OrderDocumentsModal.vue';
import OrderExtendForm from './OrderExtendForm.vue';
import OrderProformaModal from './OrderProformaModal.vue';

const { t } = useI18n();
const props = defineProps<{
    orderId: string;
    orderCode: string;
    cancelled: boolean;
    awaitingConfirmation: boolean;
    confirmationExpiryDays: number | null;
    documents: RelatedDocument[];
    commands: OrderHeaderCommands;
    reservation: ReturnType<typeof useReservationActions>;
}>();
const emit = defineEmits<{ recompute: []; cut: [] }>();

const proformasOpen = ref(false);
const documentsOpen = ref(false);
const { mobile, confirmOpen, extendOpen, cancelOpen, cancelFlow, actions, confirm } =
    props.commands;
const error = computed(() => props.reservation.error.value || cancelFlow.error.value);

async function submitConfirm(): Promise<void> {
    if (await props.reservation.confirm()) confirmOpen.value = false;
}

async function submitExtend(): Promise<void> {
    if (await props.reservation.extend()) extendOpen.value = false;
}

async function submitCancel(): Promise<void> {
    await cancelFlow.cancel();
    cancelOpen.value = false;
}

function onMenu(key: string): void {
    if (key === 'recompute') emit('recompute');
    else if (key === 'cut') emit('cut');
    else if (key === 'release') void props.reservation.release();
    else if (key === 'extend') extendOpen.value = true;
    else if (key === 'confirm') confirmOpen.value = true;
    else if (key === 'cancel') cancelOpen.value = true;
    else if (key === 'proformas') proformasOpen.value = true;
    else if (key === 'documents') documentsOpen.value = true;
}
</script>

<template>
    <div class="header-actions-block">
        <div class="header-actions">
            <MvPopover v-if="actions.confirm && confirm.allowed" v-model:open="confirmOpen">
                <template #trigger>
                    <MvButton :aria-label="t('orderDetail.actions.confirmOrder')">{{
                        t('orderDetail.actions.confirm')
                    }}</MvButton>
                </template>
                <OrderConfirmForm
                    v-model:days="reservation.form.days"
                    v-model:reason="reservation.form.reason"
                    :submitting="reservation.submitting.value"
                    @submit="submitConfirm"
                />
            </MvPopover>
            <MvButton
                v-else-if="actions.confirm"
                disabled
                :aria-label="t('orderDetail.actions.confirmOrder')"
                aria-describedby="order-confirm-blocked"
                >{{ t('orderDetail.actions.confirm') }}</MvButton
            >
            <MvButton
                v-if="actions.cancel"
                variant="secondary"
                :disabled="actions.cancelDisabled"
                :aria-label="t('orderDetail.actions.cancelOrder')"
                :aria-describedby="actions.notes.length ? 'order-actions-notes' : undefined"
                @click="cancelOpen = true"
            >
                {{ t('orderDetail.actions.cancel') }}
            </MvButton>
            <OrderConfirmHint
                v-if="awaitingConfirmation && confirm.offered"
                :days="confirmationExpiryDays"
            />
            <MvActionMenu :items="actions.menu" @select="onMenu" />
        </div>
        <div v-if="actions.notes.length" id="order-actions-notes" data-testid="actions-notes">
            <p v-for="note in actions.notes" :key="note" class="header-actions__reason">
                {{ note }}
            </p>
        </div>
        <p
            v-if="confirm.offered && !confirm.allowed"
            id="order-confirm-blocked"
            class="header-actions__reason"
            data-testid="confirm-blocked"
        >
            {{ confirm.reason }}
        </p>
    </div>
    <MvNotice v-if="error" variant="error" class="header-actions__error">{{ error }}</MvNotice>

    <OrderProformaModal
        v-if="proformasOpen"
        :order-id="orderId"
        :order-code="orderCode"
        :cancelled="cancelled"
        @close="proformasOpen = false"
    />
    <OrderDocumentsModal
        v-if="documentsOpen"
        :documents="documents"
        @close="documentsOpen = false"
    />
    <MvModal
        v-if="mobile && confirmOpen"
        :title="t('orderDetail.actions.confirmOrder')"
        @close="confirmOpen = false"
    >
        <OrderConfirmForm
            v-model:days="reservation.form.days"
            v-model:reason="reservation.form.reason"
            :submitting="reservation.submitting.value"
            @submit="submitConfirm"
        />
    </MvModal>
    <MvModal
        v-if="extendOpen"
        :title="t('orderDetail.actions.extendReservation')"
        @close="extendOpen = false"
    >
        <OrderExtendForm
            v-model:end-date="reservation.form.endDate"
            v-model:reason="reservation.form.extendReason"
            :current="reservation.expiresAt.value"
            :submitting="reservation.submitting.value"
            :error="reservation.error.value"
            @submit="submitExtend"
        />
    </MvModal>
    <MvModal
        v-if="cancelOpen"
        :title="t('orderDetail.actions.cancelTitle')"
        @close="cancelOpen = false"
    >
        <p>{{ t('orderDetail.actions.cancelText') }}</p>
        <div class="header-actions__row">
            <MvButton variant="secondary" @click="cancelOpen = false">{{
                t('orderDetail.actions.keepOrder')
            }}</MvButton>
            <MvButton variant="danger" :loading="cancelFlow.cancelling.value" @click="submitCancel">
                {{ t('orderDetail.actions.yesCancel') }}
            </MvButton>
        </div>
    </MvModal>
</template>

<style scoped>
.header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
}

.header-actions-block {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
}

.header-actions__reason {
    max-width: 420px;
    margin: 0;
    color: var(--app-text-grey);
    font-size: 12px;
    text-align: right;
}

.header-actions__error {
    margin-top: 8px;
}

.header-actions__row {
    display: flex;
    gap: 12px;
}
</style>
