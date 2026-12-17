<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import PlanCoverageSection from '../../components/territories/PlanCoverageSection.vue';
import { useProductUncovered } from '../../composables/useProductUncovered';
import ProductUncoveredCards from '../../components/territories/ProductUncoveredCards.vue';
import ProductUncoveredTable from '../../components/territories/ProductUncoveredTable.vue';
import { useTerritoryProductCoverage } from '../../composables/useTerritoryProductCoverage';
import ProductCoverageCards from '../../components/territories/ProductCoverageCards.vue';
import ProductViolationsTable from '../../components/territories/ProductViolationsTable.vue';
import ProductControlRefreshStatus from '../../components/territories/ProductControlRefreshStatus.vue';
import ProductSizeCards from '../../components/territories/ProductSizeCards.vue';

const { t } = useI18n();
const authStore = useAuthStore();
const state = useTerritoryProductCoverage();
const uncovered = useProductUncovered();
</script>

<template>
    <div class="product-coverage-page">
        <div class="product-coverage-page__header">
            <div class="product-coverage-page__breadcrumb">
                {{ t('territoryProduct.productCoverage.breadcrumb') }}
            </div>
            <h1 class="product-coverage-page__title">
                {{ t('territoryProduct.productCoverage.title') }}
                <GlossaryHint term="productCoverage" />
            </h1>
            <p class="product-coverage-page__hint">
                {{ t('territoryProduct.productCoverage.hint') }}
            </p>
        </div>
        <ProductCoverageCards
            :coverage="state.coverage.value"
            :failed="state.coverageFailed.value"
            @retry="state.reloadCoverage"
        />
        <h2 class="product-coverage-page__subtitle">
            {{ t('territoryProduct.uncovered.title') }}
        </h2>
        <p class="product-coverage-page__hint">{{ t('territoryProduct.uncovered.hint') }}</p>
        <ProductControlRefreshStatus />
        <ProductUncoveredCards
            :summary="uncovered.summary.value"
            :failed="uncovered.summaryFailed.value"
            @retry="uncovered.reloadSummary"
        />
        <ProductUncoveredTable
            :state="uncovered"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        />
        <h2 class="product-coverage-page__subtitle">
            {{ t('territoryProduct.productCoverage.violationsTitle') }}
        </h2>
        <ProductViolationsTable
            :state="state"
            :administrator-id="authStore.administrator?.id ?? 'anonymous'"
        />
        <ProductSizeCards />
        <PlanCoverageSection v-if="authStore.hasPermission('ReadSalesPlans')" type="product" />
    </div>
</template>

<style scoped>
.product-coverage-page {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.product-coverage-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.product-coverage-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

.product-coverage-page__hint {
    margin: 6px 0 0;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}

.product-coverage-page__subtitle {
    margin: 8px 0 0;
    font-size: 18px;
}

@media (max-width: 800px) {
    .product-coverage-page__breadcrumb {
        display: none;
    }

    .product-coverage-page__title {
        font-size: 22px;
    }
}
</style>
