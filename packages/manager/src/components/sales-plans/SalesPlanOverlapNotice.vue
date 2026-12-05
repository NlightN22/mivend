<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { SalesPlanOverlap } from '../../composables/salesPlanOverlap';
import { formatPeriod } from './salesPlansRows';

defineProps<{ overlap: SalesPlanOverlap }>();
const { t } = useI18n();
</script>

<template>
    <MvNotice variant="warning">
        {{
            t('salesPlans.overlap.message', {
                number: overlap.planNumber,
                period: formatPeriod(overlap.periodStart, overlap.periodEnd),
            })
        }}
        <RouterLink
            v-if="overlap.planId"
            class="sales-plan-overlap__link"
            :to="`/sales-plans/${overlap.planId}`"
            >{{ t('salesPlans.overlap.open') }}</RouterLink
        >
    </MvNotice>
</template>

<style scoped>
.sales-plan-overlap__link {
    color: inherit;
    text-decoration: underline;
}
</style>
