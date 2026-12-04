<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import type { useReservationActions } from '../../composables/useReservationActions';
import { reservationTermView } from '../../utils/reservationTerm';
import ApprovalServiceLink from '../approvals/ApprovalServiceLink.vue';

const { t } = useI18n();
const props = defineProps<{ reservation: ReturnType<typeof useReservationActions> }>();

// Only the newest request matters: an older one was replaced by it.
const latest = computed(() => props.reservation.requests.value[0] ?? null);
const view = computed(() => (latest.value ? reservationTermView(latest.value) : null));
const canResend = computed(() => {
    if (!view.value?.canResend) return false;
    return latest.value?.kind === 'confirm'
        ? props.reservation.canConfirm.value
        : props.reservation.canExtend.value;
});
</script>

<template>
    <MvPanel v-if="latest && view" :title="t('reservationTerm.card.title')">
        <div class="reservation-term" data-testid="reservation-term">
            <p class="reservation-term__line">
                <MvStatusBadge :variant="view.variant">{{ view.status }}</MvStatusBadge>
                <strong>{{ view.title }}</strong>
                <span class="reservation-term__muted">
                    {{ t('reservationTerm.card.number', { number: latest.number }) }}
                </span>
            </p>
            <p v-if="latest.justification" class="reservation-term__line">
                <span class="reservation-term__muted">{{ t('reservationTerm.card.reason') }}:</span>
                {{ latest.justification }}
            </p>
            <p v-if="latest.status === 'submitted'" class="reservation-term__muted">
                {{ t('reservationTerm.card.pendingHint') }}
            </p>
            <p v-if="view.problem" class="reservation-term__line">{{ view.problem }}</p>
            <p v-if="view.detail" class="reservation-term__muted">{{ view.detail }}</p>
            <p class="reservation-term__line">
                <ApprovalServiceLink v-if="latest.approvalUrl" :url="latest.approvalUrl" />
                <MvButton
                    v-if="canResend"
                    variant="secondary"
                    :loading="reservation.submitting.value"
                    @click="reservation.resend(latest.id)"
                >
                    {{ t('reservationTerm.card.resend') }}
                </MvButton>
            </p>
        </div>
    </MvPanel>
</template>

<style scoped>
.reservation-term {
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-wrap: anywhere;
}

.reservation-term p {
    margin: 0;
}

.reservation-term__line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.reservation-term__line :deep(a) {
    color: var(--el-color-primary-dark-2);
    font-weight: 700;
}

.reservation-term__muted {
    font-size: 12px;
    color: var(--app-text-grey);
}
</style>
