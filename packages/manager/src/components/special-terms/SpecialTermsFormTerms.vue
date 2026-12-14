<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvSelect, MvTextarea } from '@mivend/ui-kit';
import { fieldId } from '../../composables/useSpecialTermsForm';
import DiscountGrantBelowFloor from '../discounts/DiscountGrantBelowFloor.vue';
import DiscountGrantCommitmentFields from '../discounts/DiscountGrantCommitmentFields.vue';
import {
    COMMITMENT_MISS_ACTIONS,
    type SpecialTermsErrors,
    type SpecialTermsFormState,
} from './specialTermsForm';

defineProps<{ errors: SpecialTermsErrors; contractNumber?: string | null }>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const { t } = useI18n();
</script>

<template>
    <div class="special-terms-terms">
        <DiscountGrantCommitmentFields
            v-model:commitment-id="form.contractCommitmentId"
            v-model:reason="form.commitmentExceptionReason"
            :counterparty-ids="form.counterpartyIds"
            :initial-contract-number="contractNumber"
        />
        <MvNotice
            v-if="
                form.counterpartyIds.length &&
                !form.contractCommitmentId &&
                !form.commitmentExceptionReason.trim()
            "
            variant="warning"
        >
            {{ t('specialTerms.form.commitmentMissing') }}
        </MvNotice>
        <MvFormField :label="t('specialTerms.form.fields.commitmentMissAction')">
            <MvSelect
                v-model="form.commitmentMissAction"
                :title="t('specialTerms.form.fields.commitmentMissAction')"
                :options="[
                    { value: '', label: t('specialTerms.missAction.unset') },
                    ...COMMITMENT_MISS_ACTIONS.map(a => ({
                        value: a,
                        label: t(`specialTerms.missAction.${a}`),
                    })),
                ]"
            />
        </MvFormField>
        <MvFormField
            :label="t('specialTerms.form.fields.justification')"
            :error="
                errors.justification
                    ? t(`specialTerms.form.errors.${errors.justification}`)
                    : undefined
            "
        >
            <div :id="fieldId('justification')">
                <MvTextarea v-model="form.justification" :error="!!errors.justification" />
            </div>
        </MvFormField>
        <DiscountGrantBelowFloor
            v-model="form.allowsBelowFloor"
            :customers="form.counterpartyIds.length"
            :has-group-value="!!form.facetValueCode || !!form.productIds.length"
        />
    </div>
</template>

<style scoped>
.special-terms-terms {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}
</style>
