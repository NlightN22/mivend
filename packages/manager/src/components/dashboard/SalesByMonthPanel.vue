<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import SalesByMonthCard from './SalesByMonthCard.vue';

const { t } = useI18n();
const gate = usePermissionGate('ReadAnalytics');
</script>

<template>
    <SalesByMonthCard v-if="gate.allowed.value" />
    <MvPanel
        v-else
        :title="t('dashboardParts.page.salesByMonth')"
        data-testid="sales-by-month-blocked"
    >
        <MvNotice variant="info">{{ gate.reason.value }}</MvNotice>
    </MvPanel>
</template>
