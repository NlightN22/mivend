<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvPanel } from '@mivend/ui-kit';
import { useSalesConcentration } from '../../composables/useSalesConcentration';
import SalesConcentrationBody from '../sales-concentration/SalesConcentrationBody.vue';

const { t } = useI18n();
const { card, loading, failed } = useSalesConcentration();
</script>

<template>
    <MvPanel :title="t('salesConcentration.title')" data-testid="sales-concentration">
        <SalesConcentrationBody :card="card" :loading="loading" :failed="failed" />
    </MvPanel>
</template>
