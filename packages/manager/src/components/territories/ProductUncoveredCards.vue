<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvKpiCard, MvKpiCarousel, MvSkeleton } from '@mivend/ui-kit';
import type { ProductControlSummary } from '../../api/territoryProductControl';

defineProps<{ summary: ProductControlSummary | null; failed: boolean }>();
defineEmits<{ retry: [] }>();
const { t, n } = useI18n();
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('territoryProduct.uncovered.failedTitle')"
        :message="t('territoryProduct.uncovered.failedMessage')"
        @retry="$emit('retry')"
    />
    <MvSkeleton v-else-if="!summary" />
    <MvKpiCarousel v-else>
        <MvKpiCard
            :label="t('territoryProduct.uncovered.cards.products')"
            :value="n(summary.controlledProducts)"
        />
        <MvKpiCard
            :label="t('territoryProduct.uncovered.cards.pairs')"
            :value="n(summary.uncoveredPairs)"
            :caption="
                t('territoryProduct.uncovered.cards.pairsCaption', {
                    customers: n(summary.controlledCustomers),
                })
            "
            :accent="summary.uncoveredPairs > 0"
        />
        <MvKpiCard
            :label="t('territoryProduct.uncovered.cards.customers')"
            :value="n(summary.customersWithUncovered)"
            :accent="summary.customersWithUncovered > 0"
        />
    </MvKpiCarousel>
</template>
