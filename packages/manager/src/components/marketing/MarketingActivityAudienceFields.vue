<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvFormField, MvInput, MvMultiSelect } from '@mivend/ui-kit';
import type { MarketingFormState } from '../../composables/useMarketingForm';
import type { MarketingFormField } from '../../utils/marketingFormValidation';
import DocumentScopeBlock from '../document-scope/DocumentScopeBlock.vue';
import DiscountGrantCommitmentFields from '../discounts/DiscountGrantCommitmentFields.vue';
import SpecialTermsPartnerPicker from '../special-terms/SpecialTermsPartnerPicker.vue';

const props = defineProps<{ state: MarketingFormState }>();
const { t } = useI18n();
const { form, errors, partner, customerSearch, customerOptions } = props.state;

const message = (field: MarketingFormField): string | undefined =>
    errors.value[field] ? t(`marketing.form.errors.${errors.value[field]}`) : undefined;
</script>

<template>
    <MvCheckbox
        v-if="state.namesClients"
        :model-value="form.allCustomers"
        :label="t('marketing.form.allCustomers')"
        multiline
        @update:model-value="state.setAllCustomers"
    />
    <template v-if="!form.allCustomers">
        <SpecialTermsPartnerPicker
            data-field="partnerId"
            :partner="partner"
            :error="message('partnerId')"
            @pick="state.choosePartner"
        />
        <MvFormField
            v-if="partner"
            data-field="counterpartyIds"
            :label="t('marketing.form.customers')"
            :error="message('counterpartyIds')"
        >
            <div class="marketing-audience__customers">
                <MvInput
                    size="sm"
                    :model-value="customerSearch"
                    :placeholder="t('marketing.form.customerSearch')"
                    @update:model-value="customerSearch = $event"
                />
                <MvMultiSelect
                    :model-value="form.counterpartyIds"
                    :options="customerOptions"
                    :error="!!message('counterpartyIds')"
                    @update:model-value="state.updateCustomers"
                />
            </div>
        </MvFormField>
        <DiscountGrantCommitmentFields
            v-if="form.counterpartyIds.length"
            v-model:commitment-id="form.contractCommitmentId"
            v-model:reason="form.commitmentExceptionReason"
            :counterparty-ids="form.counterpartyIds"
        />
    </template>
    <DocumentScopeBlock :state="state.scope" />
</template>

<style scoped>
.marketing-audience__customers {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
}
</style>
