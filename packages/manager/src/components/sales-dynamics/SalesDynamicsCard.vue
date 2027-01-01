<script setup lang="ts">
import { computed } from 'vue';
import { MvPanel } from '@mivend/ui-kit';
import type { SalesDynamicsSubject } from '../../api/salesDynamics';
import { useSalesDynamicsView } from '../../composables/useSalesDynamics';
import SalesDynamicsCardBody from './SalesDynamicsCardBody.vue';
import SalesDynamicsHeader from './SalesDynamicsHeader.vue';

const props = defineProps<{ subject: SalesDynamicsSubject; id: string }>();
const view = useSalesDynamicsView(
    props.subject,
    computed(() => props.id),
);
</script>

<template>
    <MvPanel data-testid="sales-dynamics">
        <SalesDynamicsHeader
            v-model:period="view.period.value"
            v-model:brand-ids="view.brandIds.value"
            v-model:names="view.brandNames.value"
            :subject="subject"
        />
        <SalesDynamicsCardBody
            :card="view.card.value"
            :loading="view.loading.value"
            :failed="view.failed.value"
            :period="view.period.value"
        />
    </MvPanel>
</template>
