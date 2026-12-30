<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
    MvTextarea,
} from '@mivend/ui-kit';
import type { ContractView } from '../../api/contracts';
import { useContractLegalForm } from '../../composables/useContractLegalForm';

const props = defineProps<{ contract: ContractView }>();
const emit = defineEmits<{ close: []; saved: [contract: ContractView] }>();
const { t } = useI18n();

const form = useContractLegalForm(props.contract);
const { fields, errors } = form;
const label = (key: string): string => t(`contracts.legal.${key}`);
const channels = computed(() => [
    { value: '', label: '—' },
    { value: 'paper', label: label('channels.paper') },
    { value: 'portal', label: label('channels.portal') },
]);

async function save(): Promise<void> {
    const saved = await form.submit();
    if (saved) emit('saved', saved);
}
</script>

<template>
    <MvModal :close-label="t('contracts.card.close')" :title="label('edit')" @close="emit('close')">
        <form class="legal-form" @submit.prevent="save">
            <MvFormField :label="label('signerName')">
                <MvInput v-model="fields.signerName" />
            </MvFormField>
            <MvFormField :label="label('signerBasis')">
                <MvTextarea v-model="fields.signerBasis" />
            </MvFormField>
            <div class="legal-form__pair">
                <MvFormField :label="label('signingChannel')">
                    <MvSelect v-model="fields.signingChannel" :options="channels" />
                </MvFormField>
                <MvFormField :label="label('signedOn')">
                    <MvDateField v-model="fields.signedOn" />
                </MvFormField>
            </div>
            <div class="legal-form__pair">
                <MvFormField :label="label('templateVersion')">
                    <MvInput v-model="fields.templateVersion" />
                </MvFormField>
                <MvFormField :label="label('vatRatePercent')" :error="errors.vatRatePercent">
                    <MvInput v-model="fields.vatRatePercent" inputmode="decimal" />
                </MvFormField>
            </div>
            <MvFormField :label="label('deliveryTerms')">
                <MvTextarea v-model="fields.deliveryTerms" />
            </MvFormField>
            <div class="legal-form__pair">
                <MvFormField :label="label('noticeEmail')" :error="errors.noticeEmail">
                    <MvInput v-model="fields.noticeEmail" />
                </MvFormField>
                <MvFormField :label="label('noticeEdoId')">
                    <MvInput v-model="fields.noticeEdoId" />
                </MvFormField>
            </div>
            <div class="legal-form__pair">
                <MvFormField :label="label('terminatedOn')">
                    <MvDateField v-model="fields.terminatedOn" />
                </MvFormField>
                <MvFormField :label="label('terminationReason')">
                    <MvInput v-model="fields.terminationReason" />
                </MvFormField>
            </div>
            <MvFormField :label="label('reason')" :error="errors.reason" required>
                <MvInput v-model="form.reason.value" data-testid="contract-legal-reason" />
            </MvFormField>
            <MvNotice v-if="form.failure.value" variant="error">{{ form.failure.value }}</MvNotice>
            <div class="legal-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    label('cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :loading="form.saving.value"
                    data-testid="contract-legal-save"
                    >{{ label('save') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.legal-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.legal-form__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.legal-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

@media (max-width: 800px) {
    .legal-form__pair {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
