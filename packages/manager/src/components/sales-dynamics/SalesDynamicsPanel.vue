<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import type { SalesDynamicsSubject } from '../../api/salesDynamics';
import { usePermissionGate } from '../../composables/usePermissionGate';
import SalesDynamicsCard from './SalesDynamicsCard.vue';

defineProps<{ subject: SalesDynamicsSubject; id: string }>();
const { t } = useI18n();
const gate = usePermissionGate('ReadAnalytics');
</script>

<template>
    <SalesDynamicsCard v-if="gate.allowed.value" :subject="subject" :id="id" />
    <MvPanel v-else :title="t('salesDynamics.title')" data-testid="sales-dynamics-blocked">
        <MvNotice variant="info">{{ gate.reason.value }}</MvNotice>
    </MvPanel>
</template>
