<script setup lang="ts">
import { ref } from 'vue';
import { MvPanel } from '@mivend/ui-kit';
import { DYNAMICS_MONTHS } from '../../api/salesDynamics';
import { useSalesDynamics } from '../../composables/useSalesDynamics';
import SalesDynamicsCardBody from '../sales-dynamics/SalesDynamicsCardBody.vue';
import SalesDynamicsHeader from '../sales-dynamics/SalesDynamicsHeader.vue';

const period = ref(DYNAMICS_MONTHS);
const { card, loading, failed } = useSalesDynamics('own', ref(''), ref([]));
</script>

<template>
    <MvPanel data-testid="sales-by-month">
        <SalesDynamicsHeader v-model:period="period" subject="own" />
        <SalesDynamicsCardBody :card="card" :loading="loading" :failed="failed" :period="period" />
    </MvPanel>
</template>
