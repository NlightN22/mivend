<script setup lang="ts">
import { ref, watch } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { shopApi } from '../../api/client';
import { OrderBenefitsDocument, type OrderBenefitsQuery } from '../../api/generated/graphql';
import AppliedBenefits from '../../components/AppliedBenefits.vue';

const props = defineProps<{ orderId: string }>();
const benefits = ref<OrderBenefitsQuery['orderBenefits']>([]);

const { run } = useLatestRequest(
    async (orderId: string) => {
        try {
            return (await shopApi(OrderBenefitsDocument, { orderId })).orderBenefits;
        } catch (e) {
            console.error('[OrderBenefits]', e);
            return [];
        }
    },
    result => {
        benefits.value = result;
    },
);

watch(() => props.orderId, run, { immediate: true });
</script>

<template>
    <AppliedBenefits :benefits="benefits" />
</template>
