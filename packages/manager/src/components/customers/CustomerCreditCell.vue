<script setup lang="ts">
import { MvProgressBar } from '@mivend/ui-kit';
import { useCreditWarningPercent } from '../../composables/useCreditWarningPercent';
import { usageVariant, type CustomerRow } from './customersRows';

defineProps<{ row: CustomerRow }>();

const { percent: warningPercent } = useCreditWarningPercent();
</script>

<template>
    <div v-if="row.creditUsagePercent !== null" class="customer-credit-cell">
        <span class="mv-cell-amount"
            >{{ row.creditBalance }} · {{ Math.round(row.creditUsagePercent) }}%</span
        >
        <MvProgressBar
            :value="row.creditUsagePercent"
            :max="100"
            :variant="usageVariant(row.creditUsagePercent, warningPercent)"
        />
    </div>
    <span v-else class="mv-cell-amount">{{ row.creditBalance }}</span>
</template>

<style scoped>
.customer-credit-cell {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
}
</style>
