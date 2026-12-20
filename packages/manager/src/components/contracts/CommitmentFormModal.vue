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
    MvSwitch,
} from '@mivend/ui-kit';
import {
    COMMITMENT_KINDS,
    COMMITMENT_MODES,
    COMMITMENT_SCOPES,
    type CommitmentView,
} from '../../api/contractCommitments';
import type { ContractView } from '../../api/contracts';
import { useCommitmentForm } from '../../composables/useCommitmentForm';
import BrandPicker from './BrandPicker.vue';
import CategoryPicker from './CategoryPicker.vue';

const props = defineProps<{ contract: ContractView; commitment: CommitmentView | null }>();
const emit = defineEmits<{ close: []; saved: [commitment: CommitmentView] }>();
const { t } = useI18n();
const form = useCommitmentForm(props.contract, props.commitment);
const { fields, errors, submitted } = form;

const editing = props.commitment !== null;
const kinds = COMMITMENT_KINDS.map(k => ({
    value: k,
    label: t(`contracts.commitments.kind.${k}`),
}));
const scopes = COMMITMENT_SCOPES.map(s => ({
    value: s,
    label: t(`contracts.commitments.scope.${s}`),
}));
const modes = COMMITMENT_MODES.map(m => ({
    value: m,
    label: `${t(`contracts.commitments.mode.${m}`)} — ${t(`contracts.commitments.modeHint.${m}`)}`,
}));
const targetLabel = computed(() =>
    fields.value.kind === 'amount'
        ? t('contracts.commitments.form.targetAmount', { currency: props.contract.currency ?? '' })
        : fields.value.kind === 'weight'
          ? t('contracts.commitments.form.targetWeight')
          : t('contracts.commitments.form.targetVolume'),
);
const err = (key: string): string | undefined => (submitted.value ? errors.value[key] : undefined);

async function save(): Promise<void> {
    const saved = await form.submit();
    if (saved) emit('saved', saved);
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="
            t(
                editing
                    ? 'contracts.commitments.form.editTitle'
                    : 'contracts.commitments.form.createTitle',
            )
        "
        @close="emit('close')"
    >
        <form class="commitment-form" @submit.prevent="save">
            <p class="commitment-form__intro" data-testid="commitment-intro">
                {{ t('contracts.commitments.form.intro') }}
            </p>
            <div class="commitment-form__pair">
                <MvFormField :label="t('contracts.commitments.form.kind')">
                    <MvSelect v-model="fields.kind" :options="kinds" />
                </MvFormField>
                <MvFormField :label="t('contracts.commitments.form.scope')">
                    <MvSelect v-model="fields.scope" :options="scopes" />
                </MvFormField>
            </div>
            <MvFormField
                v-if="fields.scope === 'brand'"
                :label="t('contracts.commitments.form.brand')"
                :error="err('brand')"
            >
                <BrandPicker v-model="fields.brandManufacturerId" />
            </MvFormField>
            <MvFormField
                v-if="fields.scope === 'category'"
                :label="t('contracts.commitments.form.category')"
                :error="err('category')"
            >
                <CategoryPicker v-model="fields.productCategoryId" />
            </MvFormField>
            <MvFormField :label="targetLabel" :error="err('target')" required>
                <MvInput
                    v-model="fields.target"
                    inputmode="numeric"
                    data-testid="commitment-target"
                />
            </MvFormField>
            <MvFormField :label="t('contracts.commitments.form.mode')">
                <MvSelect v-model="fields.mode" :options="modes" />
            </MvFormField>
            <MvSwitch
                v-model="fields.customPeriod"
                :label="t('contracts.commitments.form.customPeriod')"
            />
            <div v-if="fields.customPeriod" class="commitment-form__pair">
                <MvFormField :label="t('contracts.commitments.form.validFrom')">
                    <MvDateField v-model="fields.validFrom" />
                </MvFormField>
                <MvFormField :label="t('contracts.commitments.form.validTo')">
                    <MvDateField v-model="fields.validTo" />
                </MvFormField>
            </div>
            <MvFormField
                :label="t('contracts.commitments.form.reason')"
                :error="err('reason')"
                required
            >
                <MvInput v-model="form.reason.value" data-testid="commitment-reason" />
            </MvFormField>
            <MvNotice v-if="form.failure.value" variant="error">{{ form.failure.value }}</MvNotice>
            <div class="commitment-form__actions">
                <MvButton variant="secondary" @click="emit('close')">{{
                    t('contracts.commitments.form.cancel')
                }}</MvButton>
                <MvButton
                    native-type="submit"
                    :loading="form.saving.value"
                    data-testid="commitment-save"
                    >{{ t('contracts.commitments.form.save') }}</MvButton
                >
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.commitment-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.commitment-form__intro {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.commitment-form__pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.commitment-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

@media (max-width: 800px) {
    .commitment-form__pair {
        grid-template-columns: 1fr;
    }
}
</style>
