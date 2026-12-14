<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvMultiSelect } from '@mivend/ui-kit';
import type { MarketingFormState } from '../../composables/useMarketingForm';
import DiscountGrantCommitmentFields from '../discounts/DiscountGrantCommitmentFields.vue';

const props = defineProps<{ state: MarketingFormState }>();
const { t } = useI18n();
const { form, customerSearch, customerOptions, updateCustomers } = props.state;
</script>

<template>
    <MvFormField :label="t('marketing.form.customers')">
        <span class="marketing-audience__hint">{{ t('marketing.form.customersHint') }}</span>
        <MvInput
            size="sm"
            :model-value="customerSearch"
            :placeholder="t('marketing.form.customerSearch')"
            @update:model-value="customerSearch = $event"
        />
        <MvMultiSelect
            :model-value="form.counterpartyIds"
            :options="customerOptions"
            @update:model-value="updateCustomers"
        />
    </MvFormField>

    <DiscountGrantCommitmentFields
        v-if="form.counterpartyIds.length"
        v-model:commitment-id="form.contractCommitmentId"
        v-model:reason="form.commitmentExceptionReason"
        :counterparty-ids="form.counterpartyIds"
    />
</template>

<style scoped>
.marketing-audience__hint {
    font-size: 12px;
    color: var(--el-text-color-secondary);
}
</style>
