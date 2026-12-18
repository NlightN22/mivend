<script setup lang="ts">
import { formatMoney } from '../../i18n/format';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvDocumentTotals, type DocTotalRow } from '@mivend/ui-kit';
import type { LineDiscount } from '../../api/orderLineDiscounts';
import type { OrderDetail } from '../../api/orderDetail';
import { orderTotalRows, type PriceSteps } from '../../utils/orderTotalRows';
import type { OrderCheckFinding } from '../../utils/orderCheckMessages';
import { findingTone } from '../../utils/orderLineProblems';
import type { FindingConsequence } from '../../utils/findingConsequence';
import OrderOverpaymentNotice from './OrderOverpaymentNotice.vue';

const ORDER_OVERPAID = 'order.overpaid';
const { t } = useI18n();
const props = defineProps<{
    order: OrderDetail;
    retroTotal: number | null;
    lineDiscounts: Map<string, LineDiscount>;
    findings: OrderCheckFinding[];
    consequences: Map<string, FindingConsequence>;
    priceSteps?: PriceSteps | null;
}>();

function money(amount: number): string {
    return formatMoney(amount, props.order.currencyCode);
}

const rows = computed(() => {
    const base = orderTotalRows(
        props.order,
        props.retroTotal,
        money,
        l => props.lineDiscounts.get(l.id) ?? null,
        props.priceSteps ?? null,
    );
    const sold = props.order.soldTotalWithTax;
    if (sold == null) return withShippable(base);
    // The original total stays visible; the sold total takes the emphasis.
    return [
        ...base.map(row => (row.key === 'total' ? { ...row, emphasis: false } : row)),
        {
            key: 'sold',
            label: t('orderDetail.changes.soldTotal'),
            value: money(sold),
            emphasis: true,
        },
    ];
});
// The potential shipment amount takes the emphasis when stock cuts the order; the ordered total stays beside it.
function withShippable(base: DocTotalRow[]): DocTotalRow[] {
    const shippable = props.order.shippableAmount;
    if (shippable >= props.order.totalWithTax) return base;
    return base.flatMap(row =>
        row.key === 'total'
            ? [
                  {
                      key: 'shippable',
                      label: t('orderLines.totals.shippable'),
                      value: money(shippable),
                      emphasis: true,
                  },
                  { ...row, label: t('orderLines.totals.ordered'), emphasis: false },
              ]
            : [row],
    );
}
const shortage = computed(
    () =>
        props.order.soldTotalWithTax == null &&
        props.order.shippableAmount < props.order.totalWithTax,
);
const overpaid = computed(() => props.findings.find(f => f.checkCode === ORDER_OVERPAID) ?? null);
</script>

<template>
    <MvDocumentTotals :rows="rows">
        <template #value-shippable="{ row }">
            <slot name="flag" />
            {{ row.value }}
        </template>
        <template #value-total="{ row }">
            <slot v-if="!shortage" name="flag" />
            {{ row.value }}
        </template>
    </MvDocumentTotals>
    <OrderOverpaymentNotice
        v-if="overpaid"
        :amount="money(overpaid.facts.overpaidMinor ?? 0)"
        :tone="findingTone(overpaid, consequences)"
    />
</template>
