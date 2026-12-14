<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvDateRangeField, MvFormField, MvInput, MvMultiSelect } from '@mivend/ui-kit';
import { fieldId } from '../../composables/useSpecialTermsForm';
import type { CounterpartyOption } from '../../api/discounts';
import type { PartyOption } from '../../api/specialTermsParties';
import SpecialTermsPartnerPicker from './SpecialTermsPartnerPicker.vue';
import type { SpecialTermsErrors, SpecialTermsFormState } from './specialTermsForm';

defineProps<{
    errors: SpecialTermsErrors;
    customerOptions: CounterpartyOption[];
    partner: PartyOption | null;
}>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const search = defineModel<string>('search', { required: true });
const emit = defineEmits<{ customers: [ids: string[]]; partner: [partner: PartyOption | null] }>();
const { t } = useI18n();

const message = (key: string | undefined): string | undefined =>
    key ? t(`specialTerms.form.errors.${key}`) : undefined;

function setAll(value: boolean): void {
    form.value.allCustomers = value;
    if (value) emit('partner', null);
}
</script>

<template>
    <div class="special-terms-scope">
        <MvFormField :label="t('specialTerms.form.fields.title')" :error="message(errors.title)">
            <div :id="fieldId('title')">
                <MvInput
                    v-model="form.title"
                    size="sm"
                    :maxlength="200"
                    :error="!!errors.title"
                    :placeholder="t('specialTerms.form.titleHint')"
                />
            </div>
        </MvFormField>

        <div class="special-terms-scope__period">
            <div :id="fieldId('validFrom')">
                <MvDateRangeField
                    v-model:from="form.validFrom"
                    v-model:to="form.validTo"
                    :from-label="t('specialTerms.form.fields.validFrom')"
                    :to-label="t('specialTerms.form.fields.validTo')"
                    :from-error="!!errors.validFrom"
                    :to-error="!!errors.validTo"
                />
            </div>
            <p v-if="errors.validFrom || errors.validTo" class="special-terms-scope__error">
                {{ message(errors.validFrom ?? errors.validTo) }}
            </p>
        </div>

        <div :id="fieldId('partnerId')" class="special-terms-scope__customers">
            <MvCheckbox
                :model-value="form.allCustomers"
                :label="t('specialTerms.form.allCustomers')"
                multiline
                @update:model-value="setAll"
            />
            <SpecialTermsPartnerPicker
                v-if="!form.allCustomers"
                :partner="partner"
                :error="message(errors.partnerId)"
                @pick="emit('partner', $event)"
            />
        </div>

        <MvFormField
            v-if="!form.allCustomers && partner"
            :label="t('specialTerms.form.fields.counterpartyIds')"
            :error="message(errors.counterpartyIds)"
        >
            <div :id="fieldId('counterpartyIds')" class="special-terms-scope__customers">
                <MvInput
                    v-model="search"
                    size="sm"
                    :placeholder="t('specialTerms.form.customerSearch')"
                />
                <MvMultiSelect
                    :model-value="form.counterpartyIds"
                    :options="customerOptions"
                    :error="!!errors.counterpartyIds"
                    @update:model-value="emit('customers', $event)"
                />
            </div>
        </MvFormField>
    </div>
</template>

<style scoped>
.special-terms-scope,
.special-terms-scope__customers {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}

.special-terms-scope__error {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--app-danger-btn);
}
</style>
