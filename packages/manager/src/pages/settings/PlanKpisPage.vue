<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import SalesPlanKpisTable from '../../components/sales-kpis/SalesPlanKpisTable.vue';

const { t } = useI18n();
</script>

<template>
    <div class="plan-kpis-page">
        <h1 class="plan-kpis-page__title">{{ t('salesKpis.kpis.title') }}</h1>
        <p class="plan-kpis-page__hint">{{ t('salesKpis.kpis.hint') }}</p>
        <SalesPlanKpisTable />
    </div>
</template>

<style scoped>
.plan-kpis-page__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}
.plan-kpis-page__hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
