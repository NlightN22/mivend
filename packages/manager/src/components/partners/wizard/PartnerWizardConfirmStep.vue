<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import PartnerWizardChecklist from './PartnerWizardChecklist.vue';
import type { PartnerWizardState } from '../../../composables/usePartnerWizard';

const props = defineProps<{ wizard: PartnerWizardState }>();
const emit = defineEmits<{ submit: [] }>();
const { t } = useI18n();

const blockerText = (): string =>
    props.wizard.submitBlocker.value
        ? t(`partners.wizard.issues.${props.wizard.submitBlocker.value.code}`)
        : '';
</script>

<template>
    <form class="wizard-confirm" novalidate @submit.prevent="emit('submit')">
        <div data-field="name">
            <MvFormField
                :label="t('partners.list.columns.name')"
                required
                :error="
                    wizard.fieldHasError('name') ? t('partners.errors.nameRequired') : undefined
                "
            >
                <MvInput :model-value="wizard.name.value" @update:model-value="wizard.setName" />
            </MvFormField>
        </div>
        <div data-field="manager">
            <MvNotice v-if="wizard.ownsWhatItCreates" variant="info">{{
                t('partners.wizard.confirm.selfResponsible')
            }}</MvNotice>
            <MvFormField
                v-else
                :label="t('partners.list.columns.responsible')"
                required
                :error="
                    wizard.fieldHasError('manager')
                        ? t('partners.wizard.issues.managerRequired')
                        : undefined
                "
            >
                <MvSelect
                    v-model="wizard.managerId.value"
                    :options="[
                        { value: '', label: t('partners.wizard.confirm.managerPlaceholder') },
                        ...wizard.people.value,
                    ]"
                />
            </MvFormField>
        </div>
        <PartnerWizardChecklist :errors="wizard.errors.value" :warnings="wizard.warnings.value" />
        <MvNotice v-if="wizard.submitError.value" variant="warning">{{
            t(wizard.submitError.value)
        }}</MvNotice>
        <div class="wizard-confirm__actions">
            <span v-if="wizard.submitBlocker.value" class="wizard-confirm__reason" role="status">{{
                blockerText()
            }}</span>
            <MvButton
                native-type="submit"
                :disabled="Boolean(wizard.submitBlocker.value)"
                :loading="wizard.submitting.value"
                >{{ t('partners.wizard.confirm.create') }}</MvButton
            >
        </div>
    </form>
</template>

<style scoped>
.wizard-confirm {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 640px;
}

.wizard-confirm__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 8px 16px;
}

.wizard-confirm__reason {
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
