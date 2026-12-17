<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import SalesPlanCreateForm from '../../components/sales-plans/SalesPlanCreateForm.vue';

const { t } = useI18n();
const route = useRoute();
const territoryId = computed(() =>
    typeof route.query.territory === 'string' ? route.query.territory : undefined,
);
</script>

<template>
    <div class="sales-plan-create-page">
        <div class="sales-plan-create-page__header">
            <div class="sales-plan-create-page__breadcrumb">
                <RouterLink to="/sales-plans">{{ t('salesPlans.card.breadcrumb') }}</RouterLink> /
                {{ t('salesPlans.create.title') }}
            </div>
            <h1 class="sales-plan-create-page__title">
                {{ t('salesPlans.create.title') }}
                <GlossaryHint term="salesPlan" />
            </h1>
        </div>
        <SalesPlanCreateForm :key="territoryId ?? ''" :territory-id="territoryId" />
    </div>
</template>

<style scoped>
.sales-plan-create-page__header {
    margin-bottom: 14px;
}

.sales-plan-create-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.sales-plan-create-page__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.sales-plan-create-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .sales-plan-create-page__title {
        font-size: 22px;
    }
}
</style>
