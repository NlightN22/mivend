<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { useSalesPlanCapabilities } from '../../composables/useSalesPlanCapabilities';
import SalesPlanCompanyForm from '../../components/sales-plans/SalesPlanCompanyForm.vue';

const { t } = useI18n();
const { canCreateCompany, loaded } = useSalesPlanCapabilities();
</script>

<template>
    <div class="company-plan-page">
        <div class="company-plan-page__header">
            <div class="company-plan-page__breadcrumb">
                <RouterLink to="/sales-plans">{{ t('salesPlans.card.breadcrumb') }}</RouterLink> /
                {{ t('salesPlans.companyCreate.title') }}
            </div>
            <h1 class="company-plan-page__title">
                {{ t('salesPlans.companyCreate.title') }}
                <GlossaryHint term="salesPlan" />
            </h1>
        </div>
        <SalesPlanCompanyForm v-if="canCreateCompany" />
        <MvNotice v-else-if="loaded" variant="warning">{{
            t('salesPlans.companyCreate.noRight')
        }}</MvNotice>
    </div>
</template>

<style scoped>
.company-plan-page__header {
    margin-bottom: 14px;
}

.company-plan-page__breadcrumb {
    color: var(--app-text-grey);
    font-size: 13px;
    margin-bottom: 6px;
}

.company-plan-page__breadcrumb a {
    color: inherit;
    text-decoration: none;
}

.company-plan-page__title {
    margin: 0;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .company-plan-page__title {
        font-size: 22px;
    }
}
</style>
