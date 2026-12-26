<script setup lang="ts">
import GlossaryHint from '../GlossaryHint.vue';
import { formatDate } from '../../i18n/format';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { IconCalendar, IconUser, IconUserCircle } from '@tabler/icons-vue';
import { MvStatusBadge, formatDocumentNumber } from '@mivend/ui-kit';
import { ORDER_STATE_BADGE_VARIANT, ORDER_STATE_LABEL } from '../../api/orders';
import type { OrderDetail, RelatedDocument } from '../../api/orderDetail';
import type { OrderHeaderCommands } from '../../composables/useOrderHeaderCommands';
import type { useReservationActions } from '../../composables/useReservationActions';
import OrderHeaderActions from './OrderHeaderActions.vue';
import OrderHeaderFields from './OrderHeaderFields.vue';
import { toPartnerRef } from '../../api/counterpartyParties';
import PartnerNameLink from '../partners/PartnerNameLink.vue';
import { heldConfirmationCase } from '../../utils/confirmationHold';
import { toneOfConsequence, type ProblemTone } from '../../utils/problemTone';
import { policyStageKey, type FindingConsequence } from '../../utils/findingConsequence';
import PaymentReceivedPanel from './PaymentReceivedPanel.vue';
import OrderWaitTermsHint from './OrderWaitTermsHint.vue';

const { t } = useI18n();
const props = defineProps<{
    order: OrderDetail;
    managerName: string | null;
    documents: RelatedDocument[];
    commands: OrderHeaderCommands;
    reservation: ReturnType<typeof useReservationActions>;
    contractLocked: boolean;
    blockedSkus: string[];
    blockedTone: ProblemTone;
    missingTone: ProblemTone;
    canEditDelivery: boolean;
    consequences: Map<string, FindingConsequence>;
}>();
defineEmits<{ recompute: []; cut: []; changed: [] }>();

const heldCase = computed(() =>
    props.order.customFields?.reservationState === 'AWAITING_CONFIRMATION'
        ? heldConfirmationCase(props.order.payments ?? [])
        : null,
);

// The tone of a placement badge is the consequence of the policy that decides it; a policy that is off keeps the warn tone.
const creditTone = computed(() =>
    toneOfConsequence(
        props.consequences.get(policyStageKey('credit.limit', 'checkout'))?.consequence ?? 'warn',
    ),
);
const heldTone = computed(() => {
    const code = props.order.payments
        ?.map(p => (p.metadata as { placement?: { confirmationCase?: string } } | null)?.placement)
        .find(placement => placement?.confirmationCase)?.confirmationCase;
    return toneOfConsequence(
        (code && props.consequences.get(policyStageKey(code, 'placement'))?.consequence) || 'warn',
    );
});

const partner = computed(() => toPartnerRef(props.order.counterparty?.currentPartner));

const customerName = computed(() => {
    const { customer, counterparty } = props.order;
    if (counterparty) return counterparty.shortName;
    return customer ? `${customer.firstName} ${customer.lastName}` : null;
});
</script>

<template>
    <header class="order-header">
        <div class="order-header__breadcrumb">
            <RouterLink to="/orders">{{ t('orderDetail.common.orders') }}</RouterLink> /
            {{ formatDocumentNumber(order.code) }}
        </div>
        <div class="order-header__row">
            <h1 class="order-header__title">
                {{ t('orderDetail.header.order', { number: formatDocumentNumber(order.code) }) }}
                <GlossaryHint term="order" />
                <MvStatusBadge :variant="ORDER_STATE_BADGE_VARIANT[order.state] ?? 'neutral'">
                    {{ ORDER_STATE_LABEL[order.state] ?? order.state }}
                </MvStatusBadge>
                <MvStatusBadge v-if="order.creditLimitExceeded" :variant="creditTone">
                    {{ t('orderDetail.header.creditLimitExceeded') }}
                </MvStatusBadge>
                <MvStatusBadge v-if="order.creditOverdue" :variant="creditTone">
                    {{ t('orderDetail.header.creditOverdue') }}
                </MvStatusBadge>
                <MvStatusBadge v-if="heldCase" :variant="heldTone">
                    {{ t('orderDetail.header.awaitingConfirmation', { case: heldCase }) }}
                </MvStatusBadge>
                <OrderWaitTermsHint v-if="order.waitTerms" :wait-terms="order.waitTerms" />
                <PaymentReceivedPanel
                    :order-id="order.id"
                    :payments="order.payments ?? []"
                    @confirmed="$emit('changed')"
                />
            </h1>
            <OrderHeaderActions
                :order-id="order.id"
                :order-code="order.code"
                :cancelled="order.state === 'Cancelled'"
                :awaiting-confirmation="
                    order.state !== 'Cancelled' &&
                    order.customFields?.reservationState === 'AWAITING_CONFIRMATION'
                "
                :confirmation-expiry-days="
                    order.customFields?.isExternal || order.customFields?.erpOrderId
                        ? null
                        : order.confirmationExpiryDays
                "
                :documents="documents"
                :commands="commands"
                :reservation="reservation"
                @recompute="$emit('recompute')"
                @cut="$emit('cut')"
            />
        </div>
        <div class="order-header__meta">
            <span v-if="customerName" class="order-header__item">
                <IconUser :size="16" />
                {{ t('orderDetail.header.customer') }}
                <RouterLink
                    v-if="order.counterparty"
                    :to="`/customers/${order.counterparty.id}`"
                    class="order-header__link"
                >
                    {{ customerName }}
                </RouterLink>
                <strong v-else>{{ customerName }}</strong>
            </span>
            <span v-if="partner" class="order-header__item">
                {{ t('partnerLink.label') }}
                <PartnerNameLink
                    class="order-header__link"
                    :name="partner.name"
                    :partner="partner"
                />
            </span>
            <span v-if="managerName" class="order-header__item">
                <IconUserCircle :size="16" />
                {{ t('orderDetail.header.manager') }} <strong>{{ managerName }}</strong>
            </span>
            <span class="order-header__item">
                <IconCalendar :size="16" />
                {{ t('orderDetail.header.created') }}
                <strong>{{ formatDate(order.createdAt) }}</strong>
            </span>
        </div>
        <OrderHeaderFields
            :order="order"
            :reserved-until="reservation.expiresAt.value"
            :contract-locked="contractLocked"
            :blocked-skus="blockedSkus"
            :blocked-tone="blockedTone"
            :missing-tone="missingTone"
            :can-edit-delivery="canEditDelivery"
            @changed="$emit('changed')"
        />
    </header>
</template>

<style scoped>
.order-header {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.order-header__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
}

.order-header__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.order-header__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}

.order-header__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.order-header__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 24px;
    font-size: 13px;
    color: var(--app-text-grey);
}

.order-header__item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
}

.order-header__item strong {
    color: var(--el-text-color-primary);
}

.order-header__link {
    color: var(--el-color-primary-dark-2);
    font-weight: 700;
    text-decoration: none;
}

.order-header__link:hover {
    text-decoration: underline;
}

@media (max-width: 800px) {
    .order-header__title {
        font-size: 22px;
    }
}
</style>
