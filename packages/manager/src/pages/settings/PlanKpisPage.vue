<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import SalesPlanKpisTable from '../../components/sales-kpis/SalesPlanKpisTable.vue';

const { t } = useI18n();
const canManage = computed(() => useAuthStore().hasPermission('ManageSalesPlanKpis'));
</script>

<template>
    <div v-if="!canManage" class="plan-kpis-page">
        <h1>{{ t('settingsSystem.notAuthorized') }}</h1>
    </div>
    <div v-else class="plan-kpis-page">
        <h1 class="plan-kpis-page__title">
            {{ t('salesKpis.kpis.title') }}
            <GlossaryHint term="planKpi" />
        </h1>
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
