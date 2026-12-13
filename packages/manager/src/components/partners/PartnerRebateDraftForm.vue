<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import type { RebateAgreement, RebateTemplate } from '../../api/rebate';
import { useCurrency } from '../../composables/useCurrency';
import { useRebateDraftForm } from '../../composables/useRebateDraftForm';

const props = defineProps<{
    partnerUuid: string;
    templates: RebateTemplate[];
    editing: RebateAgreement | null;
}>();
const emit = defineEmits<{ close: []; saved: [uuid: string] }>();
const { t, te } = useI18n();
const { currencyCode } = useCurrency();
const { form, template, saving, error, addStep, removeStep, submit } = useRebateDraftForm(
    props.partnerUuid,
    currencyCode,
    toRef(props, 'templates'),
    props.editing,
);

const templateName = (key: string, index: number): string =>
    te(`partners.rebate.templateNames.${key}`)
        ? t(`partners.rebate.templateNames.${key}`)
        : t('partners.rebate.form.templateN', { n: index + 1 });
const templateOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...props.templates.map((x, i) => ({ value: x.uuid, label: templateName(x.key, i) })),
]);
const metricOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...(template.value?.metrics ?? []).map(m => ({
        value: m,
        label: t(`partners.rebate.metric.${m}`),
    })),
]);
const intervalOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...(template.value?.intervals ?? []).map(i => ({
        value: i,
        label: t(`partners.rebate.interval.${i}`),
    })),
]);
const issueText = (code: string): string =>
    te(`partners.rebate.issues.${code}`) ? t(`partners.rebate.issues.${code}`) : code;
const errorText = computed(() => {
    if (!error.value) return '';
    const key = `partners.rebate.errors.${error.value.key}`;
    const head = te(key) ? t(key) : t('partners.rebate.errors.FAILED');
    return error.value.issues.length
        ? `${head} ${error.value.issues.map(issueText).join('; ')}`
        : head;
});

async function save(): Promise<void> {
    const saved = await submit();
    if (saved) emit('saved', saved.uuid);
}
</script>

<template>
    <MvModal
        :title="t(editing ? 'partners.rebate.form.editTitle' : 'partners.rebate.form.newTitle')"
        :close-label="t('partners.rebate.form.close')"
        @close="emit('close')"
    >
        <form class="rebate-form" novalidate data-testid="rebate-draft-form" @submit.prevent="save">
            <MvFormField :label="t('partners.rebate.form.template')" required>
                <MvSelect
                    v-model="form.templateUuid"
                    :options="templateOptions"
                    :disabled="!!editing"
                />
            </MvFormField>
            <div class="rebate-form__row">
                <MvFormField :label="t('partners.rebate.form.periodFrom')" required>
                    <MvDateField v-model="form.periodFrom" />
                </MvFormField>
                <MvFormField :label="t('partners.rebate.form.periodTo')" required>
                    <MvDateField v-model="form.periodTo" />
                </MvFormField>
            </div>
            <div class="rebate-form__row">
                <MvFormField :label="t('partners.rebate.form.metric')" required>
                    <MvSelect
                        v-model="form.metric"
                        :options="metricOptions"
                        :disabled="!template"
                    />
                </MvFormField>
                <MvFormField :label="t('partners.rebate.form.interval')" required>
                    <MvSelect
                        v-model="form.settlementInterval"
                        :options="intervalOptions"
                        :disabled="!template"
                    />
                </MvFormField>
            </div>
            <fieldset class="rebate-form__scale">
                <legend>{{ t('partners.rebate.form.scale') }}</legend>
                <p class="rebate-form__hint">
                    {{ t('partners.rebate.form.scaleHint', { currency: currencyCode ?? '' }) }}
                </p>
                <div
                    v-for="(step, i) in form.steps"
                    :key="i"
                    class="rebate-form__step"
                    data-testid="rebate-step"
                >
                    <MvFormField :label="t('partners.rebate.form.stepFrom')">
                        <MvInput v-model="step.threshold" inputmode="decimal" />
                    </MvFormField>
                    <MvFormField :label="t('partners.rebate.form.stepRate')">
                        <MvInput v-model="step.rate" inputmode="decimal" />
                    </MvFormField>
                    <MvButton
                        variant="secondary"
                        native-type="button"
                        :disabled="form.steps.length < 2"
                        @click="removeStep(i)"
                        >{{ t('partners.rebate.form.removeStep') }}</MvButton
                    >
                </div>
                <MvButton variant="secondary" native-type="button" @click="addStep">{{
                    t('partners.rebate.form.addStep')
                }}</MvButton>
            </fieldset>
            <div class="rebate-form__row">
                <MvFormField :label="t('partners.rebate.form.limit')">
                    <MvInput v-model="form.limit" inputmode="decimal" />
                </MvFormField>
                <MvFormField :label="t('partners.rebate.form.goal')">
                    <MvInput v-model="form.goalAmount" inputmode="decimal" />
                </MvFormField>
            </div>
            <MvNotice v-if="errorText" variant="warning" data-testid="rebate-form-error">{{
                errorText
            }}</MvNotice>
            <div class="rebate-form__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('partners.rebate.form.close')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving">{{
                    t('partners.rebate.form.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.rebate-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
}

.rebate-form__row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.rebate-form__scale {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
}

.rebate-form__scale legend {
    padding: 0;
    font-weight: 600;
}

.rebate-form__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-form__step {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    align-items: end;
    gap: 8px;
}

.rebate-form__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}

@media (max-width: 640px) {
    .rebate-form__row,
    .rebate-form__step {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
