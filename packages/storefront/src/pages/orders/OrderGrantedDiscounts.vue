<script setup lang="ts">
import { watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import { formatAmount } from './orderFormat';
import { shipmentTotalMinor, useGrantedDiscounts } from './useGrantedDiscounts';

const props = defineProps<{ orderId: string; currencyCode: string }>();
const { t } = useI18n();
const { shipments, load } = useGrantedDiscounts();

watch(
    () => props.orderId,
    id => void load(id),
    { immediate: true },
);
</script>

<template>
    <section v-if="shipments.length" class="ogd-card" data-testid="order-granted-discounts">
        <h2 class="ogd-title">{{ t('orders.detail.grantedDiscounts.title') }}</h2>
        <div
            v-for="(shipment, shipmentIndex) in shipments"
            :key="`${shipmentIndex}-${shipment.documentNumber}`"
            class="ogd-shipment"
        >
            <div class="ogd-head">
                <span class="ogd-doc">{{
                    shipment.documentDate
                        ? t('orders.detail.grantedDiscounts.document', {
                              number: shipment.documentNumber,
                              date: formatDate(shipment.documentDate),
                          })
                        : t('orders.detail.grantedDiscounts.documentNoDate', {
                              number: shipment.documentNumber,
                          })
                }}</span>
                <span class="ogd-total">{{
                    formatAmount(
                        shipmentTotalMinor(shipment),
                        shipment.currencyCode ?? currencyCode,
                    )
                }}</span>
            </div>
            <ul class="ogd-items">
                <li
                    v-for="(item, itemIndex) in shipment.items"
                    :key="`${itemIndex}-${item.productId ?? item.sku ?? item.productName ?? ''}`"
                    class="ogd-item"
                >
                    <span class="ogd-name">{{ item.productName ?? item.sku ?? '' }}</span>
                    <span class="ogd-amount">{{
                        formatAmount(item.amountMinor, shipment.currencyCode ?? currencyCode)
                    }}</span>
                </li>
            </ul>
        </div>
    </section>
</template>

<style scoped>
.ogd-card {
    background: var(--app-surface);
    border: 1px solid var(--app-nav-border);
    border-radius: 20px;
    padding: 18px 20px;
    margin-bottom: 16px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}
.ogd-title {
    margin: 0;
    font-size: 15px;
    font-weight: 900;
}
.ogd-shipment {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
}
.ogd-head,
.ogd-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    font-size: 13px;
}
.ogd-head {
    font-weight: 850;
}
.ogd-items {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
}
.ogd-name {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--app-nav-label);
}
.ogd-amount,
.ogd-total {
    flex: none;
    white-space: nowrap;
    font-weight: 850;
}
</style>
