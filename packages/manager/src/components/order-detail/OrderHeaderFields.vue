<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import type { OrderDetail } from '../../api/orderDetail';
import type { ProblemTone } from '../../utils/problemTone';
import { isNotRegisteredInErp } from '../../composables/isNotRegisteredInErp';
import { useErpContractName } from '../../composables/useErpContractName';
import OrderContractPanel from './OrderContractPanel.vue';
import OrderDeliveryPanel from './OrderDeliveryPanel.vue';
import OrderErpRegistration from './OrderErpRegistration.vue';
import ErpDocumentsLink from '../erp-documents/ErpDocumentsLink.vue';

const { t } = useI18n();
const props = defineProps<{
    order: OrderDetail;
    reservedUntil: string | null;
    contractLocked: boolean;
    blockedSkus: string[];
    blockedTone: ProblemTone;
    missingTone: ProblemTone;
    canEditDelivery: boolean;
}>();
defineEmits<{ changed: [] }>();
const erpContractName = useErpContractName(
    () => (props.order.customFields.isExternal ? props.order.counterparty?.id : null),
    () => props.order.customFields.erpContractId,
);
</script>

<template>
    <dl class="order-fields">
        <div v-if="reservedUntil" class="order-fields__cell">
            <dt>{{ t('orderDetail.fields.reservedUntil') }}</dt>
            <dd data-testid="order-reserved-until">{{ formatDate(reservedUntil) }}</dd>
        </div>
        <div class="order-fields__cell">
            <dt>{{ t('orderDetail.fields.contract') }}</dt>
            <dd>
                <span v-if="order.customFields.isExternal" data-testid="order-erp-contract">
                    {{ t('orderDetail.contract.fromErp') }}:
                    {{ erpContractName ?? order.customFields.erpContractId ?? '—' }}
                </span>
                <OrderContractPanel
                    v-else
                    :order-id="order.id"
                    :locked="contractLocked"
                    :blocked-skus="blockedSkus"
                    :blocked-tone="blockedTone"
                    :missing-tone="missingTone"
                    @changed="$emit('changed')"
                />
            </dd>
        </div>
        <div class="order-fields__cell">
            <dt>{{ t('orderDetail.fields.delivery') }}</dt>
            <dd>
                <OrderDeliveryPanel
                    :order-id="order.id"
                    :shipping-codes="order.shippingLines.map(l => l.shippingMethod?.code ?? '')"
                    :trading-point-id="order.customFields.tradingPointId"
                    :delivery-address="order.customFields.deliveryAddress"
                    :points="order.counterparty?.tradingPoints ?? []"
                    :can-edit="canEditDelivery"
                    @changed="$emit('changed')"
                />
            </dd>
        </div>
        <div class="order-fields__cell">
            <dt>{{ t('orderDetail.fields.priceType') }}</dt>
            <dd data-testid="order-price-type">
                {{ order.counterparty?.priceType ?? '—' }}
            </dd>
        </div>
        <div class="order-fields__cell">
            <dt>{{ t('orderDetail.fields.erpRegistration') }}</dt>
            <dd>
                <OrderErpRegistration
                    :not-registered="isNotRegisteredInErp(order.customFields)"
                    :erp-status="order.customFields.erpRegistrationStatus ?? null"
                    :document-number="order.customFields.erpRegistrationDocumentNumber ?? null"
                    :rejection-code="order.customFields.erpRejectionReasonCode ?? null"
                    :rejection-text="order.customFields.erpRejectionReasonText ?? null"
                    :raw-erp-status="order.customFields.erpStatus ?? null"
                />
            </dd>
        </div>
        <div class="order-fields__cell">
            <dt>{{ t('orderDetail.fields.relatedDocuments') }}</dt>
            <dd><ErpDocumentsLink :order-id="order.id" /></dd>
        </div>
    </dl>
</template>

<style scoped>
.order-fields {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 14px 24px;
    margin: 0;
    padding: 14px 16px;
    border: 1px solid var(--app-nav-border);
    border-radius: var(--app-radius-md, 12px);
    background: var(--app-surface);
}

.order-fields__cell {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
}

.order-fields dt {
    color: var(--app-text-grey);
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
}

.order-fields dd {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
}
</style>
