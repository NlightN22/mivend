<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorState, MvKpiCard, MvKpiCarousel, MvSkeleton } from '@mivend/ui-kit';
import {
    VIOLATION_TYPES,
    formatShare,
    openCount,
    type ProductCoverage,
} from '../../api/territoryProductCoverage';

defineProps<{ coverage: ProductCoverage | null; failed: boolean }>();
defineEmits<{ retry: [] }>();
const { t, n } = useI18n();
</script>

<template>
    <MvErrorState
        :retry-label="t('common.retry')"
        v-if="failed"
        :title="t('territoryProduct.productCoverage.cardsFailedTitle')"
        :message="t('territoryProduct.productCoverage.cardsFailedMessage')"
        @retry="$emit('retry')"
    />
    <MvSkeleton v-else-if="!coverage" />
    <MvKpiCarousel v-else>
        <MvKpiCard
            :label="t('territoryProduct.productCoverage.cards.productTerritories')"
            :value="coverage.productTerritories"
        />
        <MvKpiCard
            v-for="type in VIOLATION_TYPES"
            :key="type"
            :label="t(`territoryProduct.productCoverage.cards.open.${type}`)"
            :value="openCount(coverage, type)"
            :accent="openCount(coverage, type) > 0"
        />
        <MvKpiCard
            :label="t('territoryProduct.productCoverage.cards.share')"
            :value="formatShare(coverage.coverageShare)"
            :caption="
                t('territoryProduct.productCoverage.cards.shareCaption', {
                    pairs: n(coverage.pairs),
                    counterparties: n(coverage.controlledCounterparties),
                    products: n(coverage.activeProducts),
                })
            "
        />
        <MvKpiCard
            :label="t('territoryProduct.productCoverage.cards.without')"
            :value="n(coverage.pairsWithoutTerritory)"
            :caption="
                t('territoryProduct.productCoverage.cards.withoutCaption', {
                    covered: n(coverage.pairsWithOneTerritory),
                })
            "
            :accent="coverage.pairsWithoutTerritory > 0"
        />
    </MvKpiCarousel>
</template>
