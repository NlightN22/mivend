<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { roundedPercent, type OrderBenefits } from '../../api/orderBenefits';
import { formatPercent } from '../../i18n/format';
import type { SummaryGap } from '../../utils/orderPriceSummary';

defineProps<{
    gaps: SummaryGap[];
    failed: boolean;
    next: OrderBenefits['next'];
    secured: OrderBenefits['lines'];
    benefitsFailed: boolean;
    lines: { id: string; name: string }[];
}>();
const { t } = useI18n();
</script>

<template>
    <div class="price-notes" data-testid="order-price-notes">
        <MvNotice v-if="failed" variant="error">{{ t('orderPriceSummary.failed') }}</MvNotice>
        <MvNotice v-if="benefitsFailed" variant="error">{{
            t('orderBenefits.loadFailed')
        }}</MvNotice>
        <MvNotice
            v-for="gap in gaps"
            :key="gap"
            :variant="gap === 'changed' ? 'warning' : 'info'"
            >{{ t(`orderPriceSummary.gap.${gap}`) }}</MvNotice
        >
        <p
            v-for="line in secured.filter(l => l.securedQuantity < l.orderedQuantity)"
            :key="line.orderLineId"
            class="price-notes__secured"
            data-testid="order-secured-line"
        >
            {{
                t('orderBenefits.secured', {
                    name: lines.find(l => l.id === line.orderLineId)?.name ?? '',
                    ordered: line.orderedQuantity,
                    secured: line.securedQuantity,
                })
            }}
        </p>
        <p
            v-for="step in next"
            :key="step.orderLineId"
            class="price-notes__next"
            data-testid="order-benefit-next"
        >
            {{
                t('orderBenefits.next', {
                    qty: step.addQuantity,
                    percent: formatPercent(roundedPercent(step.percent)),
                    name: lines.find(line => line.id === step.orderLineId)?.name ?? '',
                })
            }}
        </p>
    </div>
</template>

<style scoped>
.price-notes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
    overflow-wrap: anywhere;
}

.price-notes__secured {
    margin: 0;
    color: var(--app-stock-low-fg);
    font-size: 13px;
    text-align: right;
}

.price-notes__next {
    margin: 0;
    color: var(--app-nav-accent);
    font-size: 13px;
    text-align: right;
}
</style>
