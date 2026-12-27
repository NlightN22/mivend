<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import PlanningHowTo from '../../components/planning/PlanningHowTo.vue';
import SalesPlansList from '../../components/sales-plans/SalesPlansList.vue';

const { t } = useI18n();
</script>

<template>
    <div class="sales-plans-page">
        <div class="sales-plans-page__header">
            <div class="sales-plans-page__breadcrumb">{{ t('salesPlans.page.breadcrumb') }}</div>
            <h1 class="sales-plans-page__title">
                {{ t('salesPlans.page.title') }}
                <GlossaryHint term="salesPlan" />
                <PlanningHowTo />
            </h1>
        </div>

        <SalesPlansList />
    </div>
</template>

<style scoped>
.sales-plans-page__header {
    margin-bottom: 14px;
}

.sales-plans-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.sales-plans-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .sales-plans-page__breadcrumb {
        display: none;
    }

    .sales-plans-page__title {
        font-size: 22px;
    }
}
</style>
