<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import { usePermissionGate } from '../../composables/usePermissionGate';
import OrderFrequencyCard from './OrderFrequencyCard.vue';

const { t } = useI18n();
const gate = usePermissionGate('ReadAnalytics');
</script>

<template>
    <OrderFrequencyCard v-if="gate.allowed.value" />
    <MvPanel v-else :title="t('orderFrequency.title')" data-testid="order-frequency-blocked">
        <MvNotice variant="info">{{ gate.reason.value }}</MvNotice>
    </MvPanel>
</template>
