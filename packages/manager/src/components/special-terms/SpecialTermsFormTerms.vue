<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvSelect, MvTextarea } from '@mivend/ui-kit';
import type { SpecialTermsCaps } from 'shared/src/special-terms-caps';
import { fieldId } from '../../composables/specialTermsFocus';
import SpecialTermsCommitmentLevel from './SpecialTermsCommitmentLevel.vue';
import RebateFundingFields from '../commercial-terms/RebateFundingFields.vue';
import DiscountGrantBelowFloor from '../discounts/DiscountGrantBelowFloor.vue';
import DiscountGrantCommitmentFields from '../discounts/DiscountGrantCommitmentFields.vue';
import type { DocumentTemplate } from '../../api/documentTemplates';
import { fieldState } from '../../utils/documentTemplate';
import {
    COMMITMENT_MISS_ACTIONS,
    type SpecialTermsErrors,
    type SpecialTermsFormState,
} from './specialTermsForm';

const props = defineProps<{
    errors: SpecialTermsErrors;
    contractNumber?: string | null;
    template: DocumentTemplate | null;
    caps: SpecialTermsCaps | null;
}>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const { t } = useI18n();
const commitmentRule = computed(() => fieldState(props.template, 'commitment'));
const basisRule = computed(() => fieldState(props.template, 'basis'));
</script>

<template>
    <div class="special-terms-terms">
        <SpecialTermsCommitmentLevel
            v-model:level="form.commitmentLevel"
            :caps="caps"
            :valid-from="form.validFrom"
            :error="errors.commitmentLevel"
        />
        <div :id="fieldId('contractCommitmentId')">
            <DiscountGrantCommitmentFields
                v-model:commitment-id="form.contractCommitmentId"
                v-model:reason="form.commitmentExceptionReason"
                :counterparty-ids="form.counterpartyIds"
                :initial-contract-number="contractNumber"
                :hide-link="commitmentRule.hidden"
            />
            <p v-if="errors.contractCommitmentId" class="special-terms-terms__error" role="alert">
                {{ t(`specialTerms.form.errors.${errors.contractCommitmentId}`) }}
            </p>
        </div>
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
            v-if="!basisRule.hidden"
            :label="t('specialTerms.form.fields.justification')"
            :error="
                errors.justification
                    ? t(`specialTerms.form.errors.${errors.justification}`)
                    : undefined
            "
        >
            <div :id="fieldId('justification')">
                <MvTextarea
                    v-model="form.justification"
                    :error="!!errors.justification"
                    :disabled="basisRule.locked"
                />
            </div>
        </MvFormField>
        <DiscountGrantBelowFloor
            v-if="form.benefitType !== 'markup'"
            v-model="form.allowsBelowFloor"
            :customers="form.counterpartyIds.length"
            :has-group-value="!!form.facetValueCode || !!form.productIds.length"
        />
        <div :id="fieldId('funding')">
            <RebateFundingFields v-model="form" :id-prefix="fieldId('funding') + '-shares'" />
        </div>
    </div>
</template>

<style scoped>
.special-terms-terms {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 14px;
}

.special-terms-terms__error {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--app-danger-btn);
}
</style>
