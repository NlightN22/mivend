<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvErrorSummary, type ErrorSummaryItem } from '@mivend/ui-kit';

defineProps<{ head: string; fill: ErrorSummaryItem[]; financial: ErrorSummaryItem[] }>();
const { t } = useI18n();
</script>

<template>
    <div v-if="head || financial.length" class="rebate-form-summary">
        <MvErrorSummary v-if="head" :title="head" :items="fill" />
        <MvErrorSummary
            v-if="financial.length"
            variant="warning"
            :title="t('formValidation.financialTitle')"
            :items="financial"
            data-testid="rebate-form-deviation"
        />
    </div>
</template>

<style scoped>
.rebate-form-summary {
    display: grid;
    gap: 8px;
}
</style>
