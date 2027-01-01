<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import SalesConcentrationCard from './SalesConcentrationCard.vue';

const { t } = useI18n();
const gate = usePermissionGate('ReadAnalytics');
</script>

<template>
    <SalesConcentrationCard v-if="gate.allowed.value" />
    <MvPanel
        v-else
        :title="t('salesConcentration.title')"
        data-testid="sales-concentration-blocked"
    >
        <MvNotice variant="info">{{ gate.reason.value }}</MvNotice>
    </MvPanel>
</template>
