<script setup lang="ts">
import { formatDate } from '../../i18n/format';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvLineChangeCell, MvStatusBadge } from '@mivend/ui-kit';
import type { OrderDetail } from './useOrderDetail';
import ShortOfStockMark from '../../components/ShortOfStockMark.vue';
import { isShortSecured, securedNumber } from '../../components/securedCount';
import { formatAmount } from './orderFormat';
import LinePriceExplanation from './LinePriceExplanation.vue';
import { useLineChanges } from './useLineChanges';

const props = defineProps<{ order: OrderDetail }>();
const { t } = useI18n();
const { hasChanges, changeOf } = useLineChanges(() => props.order);
type Line = OrderDetail['lines'][number];
const isShort = (line: Line): boolean => isShortSecured(line.quantity, line.securedQuantity);
const showReserve = computed(() => props.order.lines.some(line => line.reserved || isShort(line)));

const shortCount = (line: Line): string =>
    t('secured.of', {
        secured: securedNumber(line.securedQuantity ?? 0),
        ordered: securedNumber(line.quantity),
    });
const shortHint = (line: Line): string =>
    t(line.reserved ? 'secured.reserved' : 'secured.notReserved', { count: shortCount(line) });

function formatUntil(iso: string): string {
    return formatDate(iso, { day: 'numeric', month: 'long' });
}
</script>

<template>
    <div class="olt">
        <div class="olt-head">
            <h2 class="olt-title">{{ t('orders.detail.items') }}</h2>
            <MvStatusBadge v-if="hasChanges" variant="warning">{{
                t('orders.detail.changes.badge')
            }}</MvStatusBadge>
        </div>
        <table class="olt-table">
            <thead>
                <tr>
                    <th>{{ t('orders.detail.sku') }}</th>
                    <th>{{ t('orders.detail.product') }}</th>
                    <th v-if="showReserve">{{ t('orders.detail.reserve') }}</th>
                    <th class="olt-num">
                        {{
                            hasChanges ? t('orders.detail.changes.ordered') : t('orders.detail.qty')
                        }}
                    </th>
                    <th v-if="hasChanges" class="olt-num">
                        {{ t('orders.detail.changes.actual') }}
                    </th>
                    <th v-if="hasChanges" class="olt-num">
                        {{ t('orders.detail.changes.change') }}
                    </th>
                    <th class="olt-num">{{ t('orders.detail.price') }}</th>
                    <th class="olt-num">{{ t('orders.detail.total') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr
                    v-for="line in order.lines"
                    :key="line.id"
                    :class="{ 'olt-short': isShort(line) || line.shortOfStock }"
                >
                    <td class="olt-sku">{{ line.productVariant.sku }}</td>
                    <td class="olt-product">
                        {{ line.productVariant.product.name }}
                        <ShortOfStockMark v-if="line.shortOfStock && !isShort(line)" />
                    </td>
                    <td v-if="showReserve" class="olt-reserve">
                        <span v-if="isShort(line)" class="olt-warn" data-testid="secured-count">
                            {{ shortCount(line) }}
                            <ShortOfStockMark :text="shortHint(line)" />
                        </span>
                        <span v-else-if="line.reserved && line.securedQuantity != null">
                            {{ securedNumber(line.securedQuantity) }}
                        </span>
                        <MvStatusBadge v-else-if="line.reserved" variant="success">{{
                            t('orders.detail.reserved')
                        }}</MvStatusBadge>
                        <span v-if="line.reserved && line.reservedUntil" class="olt-until">{{
                            t('orders.detail.reservedUntil', {
                                date: formatUntil(line.reservedUntil),
                            })
                        }}</span>
                    </td>
                    <td class="olt-num">{{ line.quantity }}</td>
                    <td v-if="hasChanges" class="olt-num">
                        {{ changeOf(line.id)?.actual ?? line.quantity }}
                    </td>
                    <td v-if="hasChanges" class="olt-num">
                        <MvLineChangeCell
                            v-if="changeOf(line.id)"
                            :events="changeOf(line.id)!.events"
                            :ordered="changeOf(line.id)!.ordered"
                            :actual="changeOf(line.id)!.actual"
                            :heading="t('orders.detail.changes.heading')"
                            :product-name="line.productVariant.product.name"
                            :sku="line.productVariant.sku"
                            :footer="
                                t('orders.detail.changes.footer', {
                                    actual: changeOf(line.id)!.actual,
                                    ordered: changeOf(line.id)!.ordered,
                                })
                            "
                            :info-label="t('orders.detail.changes.info')"
                        />
                    </td>
                    <td class="olt-num">
                        {{ formatAmount(line.discountedUnitPriceWithTax, order.currencyCode) }}
                        <LinePriceExplanation :order-line-id="line.id" />
                    </td>
                    <td class="olt-num olt-bold">
                        {{ formatAmount(line.discountedLinePriceWithTax, order.currencyCode) }}
                    </td>
                </tr>
            </tbody>
        </table>
    </div>
</template>

<style scoped>
.olt {
    min-width: 0;
    overflow-x: auto;
    background: var(--app-surface);
    border: 1px solid var(--app-nav-border);
    border-radius: 20px;
    padding: 18px 20px;
}
.olt-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 0 14px;
}
.olt-title {
    margin: 0;
    font-size: 20px;
    font-weight: 950;
    letter-spacing: -0.035em;
}
.olt-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
}
.olt-table th {
    text-align: left;
    padding: 10px;
    background: var(--el-bg-color-page);
    color: var(--app-nav-label);
    font-weight: 850;
    font-size: 12px;
}
.olt-table td {
    padding: 12px 10px;
    border-bottom: 1px solid var(--app-nav-border);
}
.olt-table th.olt-num,
.olt-num {
    text-align: right;
    white-space: nowrap;
}
.olt-product {
    min-width: 140px;
}
.olt-reserve {
    white-space: nowrap;
}
.olt-warn {
    color: var(--app-warn-fg);
    font-weight: 850;
}
.olt-short td:first-child {
    box-shadow: inset 3px 0 0 var(--app-warn-fg);
}
.olt-until {
    display: block;
    color: var(--app-nav-label);
    font-size: 12px;
}
.olt-sku {
    color: var(--app-nav-label);
    font-weight: 850;
    white-space: nowrap;
}
.olt-bold {
    font-weight: 950;
}

@media (max-width: 640px) {
    .olt {
        padding: 14px 10px;
    }

    .olt-table th,
    .olt-table td {
        padding: 8px 5px;
    }

    .olt-sku {
        font-size: 11px;
    }
}
</style>
