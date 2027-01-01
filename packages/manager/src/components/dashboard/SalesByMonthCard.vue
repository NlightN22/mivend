<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { useSalesDynamics } from '../../composables/useSalesDynamics';
import SalesDynamicsCardBody from '../sales-dynamics/SalesDynamicsCardBody.vue';

const { t } = useI18n();
const { card, loading, failed } = useSalesDynamics('own', ref(''), ref([]));
</script>

<template>
    <MvPanel :title="t('dashboardParts.page.salesByMonth')" data-testid="sales-by-month">
        <SalesDynamicsCardBody :card="card" :loading="loading" :failed="failed" />
        <p v-if="card?.state === 'OK' && card.currencies.length" class="sbm-note">
            {{ t('dashboardParts.page.salesByMonthPartial') }}
        </p>
    </MvPanel>
</template>

<style scoped>
.sbm-note {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
