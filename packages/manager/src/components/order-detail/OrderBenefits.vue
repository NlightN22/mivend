<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { benefitKindKey, roundedPercent, type OrderBenefits } from '../../api/orderBenefits';
import { formatPercent } from '../../i18n/format';

const props = defineProps<{
    benefits: OrderBenefits | null;
    failed: boolean;
    lines: { id: string; name: string }[];
}>();
const { t } = useI18n();
const nameOf = (id: string): string => props.lines.find(line => line.id === id)?.name ?? '';
const visible = computed(
    () =>
        props.failed ||
        (props.benefits && (props.benefits.applied.length || props.benefits.next.length)),
);
</script>

<template>
    <MvPanel v-if="visible" data-testid="order-benefits">
        <h2 class="order-benefits__title">{{ t('orderBenefits.title') }}</h2>
        <p v-if="failed" class="order-benefits__muted" data-testid="order-benefits-failed">
            {{ t('orderBenefits.loadFailed') }}
        </p>
        <template v-else-if="benefits">
            <ul v-if="benefits.applied.length" class="order-benefits__list">
                <li
                    v-for="(item, index) in benefits.applied"
                    :key="index"
                    data-testid="order-benefit"
                >
                    {{
                        t(benefitKindKey(item.sourceKind), {
                            percent: formatPercent(roundedPercent(item.percent)),
                        })
                    }}
                    <template v-if="item.sourceTitle || item.sourceNumber">
                        · {{ item.sourceTitle || `№ ${item.sourceNumber}` }}
                    </template>
                    <span class="order-benefits__muted">
                        · {{ t('orderBenefits.lines', { n: item.lineCount }, item.lineCount) }}
                    </span>
                </li>
            </ul>
            <ul v-if="benefits.next.length" class="order-benefits__list">
                <li
                    v-for="step in benefits.next"
                    :key="step.orderLineId"
                    class="order-benefits__next"
                    data-testid="order-benefit-next"
                >
                    {{
                        t('orderBenefits.next', {
                            qty: step.addQuantity,
                            percent: formatPercent(roundedPercent(step.percent)),
                            name: nameOf(step.orderLineId),
                        })
                    }}
                </li>
            </ul>
        </template>
    </MvPanel>
</template>

<style scoped>
.order-benefits__title {
    margin: 0 0 8px;
    font-size: 15px;
}

.order-benefits__list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
    margin: 0 0 8px;
    padding-left: 18px;
    overflow-wrap: anywhere;
}

.order-benefits__muted {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.order-benefits__next {
    color: var(--app-nav-accent);
}
</style>
