<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDocumentTotals,
    MvNotice,
    MvPanel,
    MvSkeleton,
    type DocTotalRow,
} from '@mivend/ui-kit';
import type { OrderDetailLine } from '../../api/orderDetail';
import { useOrderLineTrace } from '../../composables/useOrderLineTrace';
import { formatMoney } from '../../i18n/format';
import { summarizeOrderPrice } from '../../utils/orderPriceSummary';
import OrderPriceBreakdownModal from './OrderPriceBreakdownModal.vue';

const { t } = useI18n();
const props = defineProps<{
    orderId: string;
    lines: OrderDetailLine[];
    goodsTotal: number;
    currencyCode: string;
}>();

// One read covers every line of the order; a reload of the order reads again.
const traces = useOrderLineTrace(() => props.orderId);
watch(
    () => props.lines,
    () => void traces.load(),
    { immediate: true },
);
const open = ref(false);
const firstLoad = computed(() => traces.loading.value && traces.byLine.value.size === 0);
const summary = computed(() =>
    summarizeOrderPrice(
        props.lines,
        traces.failed.value ? new Map() : traces.byLine.value,
        props.goodsTotal,
    ),
);

const money = (minor: number): string => formatMoney(minor, props.currencyCode);

function benefitRow(key: string, label: string, benefit: number | null): DocTotalRow {
    if (benefit === null) return { key, label, value: t('orderPriceSummary.unknown') };
    return {
        key,
        label,
        value: money(benefit === 0 ? 0 : -benefit),
        note: benefit < 0 ? t('orderPriceSummary.markup') : undefined,
    };
}

const rows = computed<DocTotalRow[]>(() => {
    const { before, benefits } = summary.value;
    return [
        {
            key: 'before',
            label: t('orderPriceSummary.before'),
            value: before === null ? t('orderPriceSummary.unknown') : money(before),
        },
        benefitRow('special-terms', t('orderPriceSummary.specialTerms'), benefits['special-terms']),
        benefitRow('marketing', t('orderPriceSummary.promotion'), benefits.marketing),
        benefitRow('operative', t('orderPriceSummary.operative'), benefits.operative),
        {
            key: 'total',
            label: t('orderPriceSummary.total'),
            value: money(props.goodsTotal),
            emphasis: true,
        },
    ];
});
</script>

<template>
    <MvPanel :title="t('orderPriceSummary.title')">
        <template #header-actions>
            <MvButton
                variant="secondary"
                size="sm"
                :disabled="traces.byLine.value.size === 0"
                @click="open = true"
            >
                {{ t('orderPriceSummary.breakdown') }}
            </MvButton>
        </template>
        <MvSkeleton v-if="firstLoad" height="160px" />
        <template v-else>
            <MvNotice v-if="traces.failed.value" variant="error">{{
                t('orderPriceSummary.failed')
            }}</MvNotice>
            <template v-else>
                <MvNotice
                    v-for="gap in summary.gaps"
                    :key="gap"
                    :variant="gap === 'changed' ? 'warning' : 'info'"
                    >{{ t(`orderPriceSummary.gap.${gap}`) }}</MvNotice
                >
            </template>
            <MvDocumentTotals :rows="rows" />
            <p class="price-summary__hint">{{ t('orderPriceSummary.atConfirmation') }}</p>
        </template>
        <OrderPriceBreakdownModal
            v-if="open"
            :lines="lines"
            :traces="traces.byLine.value"
            :currency-code="currencyCode"
            @close="open = false"
        />
    </MvPanel>
</template>

<style scoped>
.price-summary__hint {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 12px;
    text-align: right;
}
</style>
