<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvDateField, MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import type { RebateProgram, RebateProgramTemplate } from '../../api/rebateProgram';
import { useCurrency } from '../../composables/useCurrency';
import { useFormIssueView } from '../../composables/useFormIssueView';
import { useRebateProgramForm } from '../../composables/useRebateProgramForm';
import { useTemplateFields } from '../../composables/useTemplateFields';
import { codeLabel } from '../../utils/rebateProgramView';
import { useAuthStore } from '../../stores/auth';
import FormDraftNotice from './FormDraftNotice.vue';
import RebateFormSummary from './RebateFormSummary.vue';
import RebateScaleEditor from './RebateScaleEditor.vue';
import RebateScopeSection from './RebateScopeSection.vue';
import TemplateHint from './TemplateHint.vue';

const props = defineProps<{ templates: RebateProgramTemplate[]; editing: RebateProgram | null }>();
const emit = defineEmits<{ saved: [uuid: string] }>();
const { t, te } = useI18n();
const { currencyCode } = useCurrency();
const auth = useAuthStore();
const { form, template, saving, error, restored, discardRestored, addStep, removeStep, submit } =
    useRebateProgramForm(
        currencyCode,
        toRef(props, 'templates'),
        props.editing,
        () => auth.administrator?.id ?? null,
    );

const options = (prefix: string, codes: string[]): { value: string; label: string }[] => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...codes.map(code => ({ value: code, label: codeLabel(t, te, prefix, code) })),
];
const templateOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...props.templates
        .filter(x => x.current && (x.usable || x.uuid === form.value.templateUuid))
        .map(x => ({
            value: x.uuid,
            label: x.name ?? codeLabel(t, te, 'commercialTerms.programs.templateNames', x.key),
        })),
]);
const metricOptions = computed(() =>
    options('partners.rebate.metric', template.value?.metrics ?? []),
);
const intervalOptions = computed(() =>
    options('partners.rebate.interval', template.value?.intervals ?? []),
);
const goalKindOptions = computed(() =>
    options('commercialTerms.programs.goalKind', template.value?.goalKinds ?? []),
);
const budgetOptions = computed(() =>
    options('commercialTerms.programs.budgetPolicy', template.value?.budgetPolicies ?? []),
);
const FIELD_LABELS: Record<string, string> = {
    template: 'commercialTerms.programs.form.template',
    periodFrom: 'partners.rebate.form.periodFrom',
    periodTo: 'partners.rebate.form.periodTo',
    metric: 'partners.rebate.form.metric',
    interval: 'partners.rebate.form.interval',
    scale: 'partners.rebate.form.scale',
    eachLimit: 'commercialTerms.programs.form.limitEach',
    totalLimit: 'commercialTerms.programs.form.limitProgram',
    goalKind: 'commercialTerms.programs.form.goalKind',
    goalAmount: 'commercialTerms.programs.form.goalAmount',
    budgetPolicy: 'commercialTerms.programs.form.budgetPolicy',
};
const { fieldId, head, fillItems, financialItems, errorOf, warningOf } = useFormIssueView(error, {
    idPrefix: 'program-field',
    errorsPrefix: 'commercialTerms.programs.errors',
    issuesPrefix: 'commercialTerms.programs.issues',
    fieldLabel: field => t(FIELD_LABELS[field]),
});

const { view, hint } = useTemplateFields(() => template.value?.fieldRules);
const participants = ref<InstanceType<typeof RebateScopeSection> | null>(null);
const limitRequired = (field: string): boolean => view(field).required || !!view(field).max;

async function save(): Promise<void> {
    if (!(participants.value?.check() ?? true)) return;
    const saved = await submit();
    if (saved && ((await participants.value?.save(saved.uuid)) ?? true)) emit('saved', saved.uuid);
}
</script>

<template>
    <form class="program-form" novalidate data-testid="rebate-program-form" @submit.prevent="save">
        <FormDraftNotice v-if="restored" :disabled="saving" @discard="discardRestored" />
        <RebateFormSummary
            :head="head"
            :fill="fillItems"
            :financial="financialItems"
            data-testid="program-form-error"
        />
        <MvFormField
            :id="fieldId('template')"
            :label="t('commercialTerms.programs.form.template')"
            :error="errorOf('template')"
            required
        >
            <MvSelect
                v-model="form.templateUuid"
                :error="!!errorOf('template')"
                :options="templateOptions"
                :disabled="!!editing && !!template?.current"
            />
        </MvFormField>
        <div class="program-form__row">
            <MvFormField
                :id="fieldId('periodFrom')"
                :label="t('partners.rebate.form.periodFrom')"
                :error="errorOf('periodFrom')"
                required
            >
                <MvDateField v-model="form.periodFrom" :error="!!errorOf('periodFrom')" />
            </MvFormField>
            <MvFormField
                :id="fieldId('periodTo')"
                :label="t('partners.rebate.form.periodTo')"
                :error="errorOf('periodTo')"
                required
            >
                <MvDateField v-model="form.periodTo" :error="!!errorOf('periodTo')" />
            </MvFormField>
        </div>
        <div class="program-form__row">
            <MvFormField
                :id="fieldId('metric')"
                :label="t('partners.rebate.form.metric')"
                :error="errorOf('metric')"
                required
            >
                <MvSelect
                    v-model="form.metric"
                    :error="!!errorOf('metric')"
                    :options="metricOptions"
                    :disabled="!template"
                />
            </MvFormField>
            <MvFormField
                v-if="!view('settlementInterval').hidden"
                :id="fieldId('interval')"
                :label="t('partners.rebate.form.interval')"
                :error="errorOf('interval')"
                required
            >
                <MvSelect
                    v-model="form.settlementInterval"
                    :error="!!errorOf('interval')"
                    :options="intervalOptions"
                    :disabled="!template || view('settlementInterval').locked"
                />
            </MvFormField>
        </div>
        <RebateScaleEditor
            :steps="form.steps"
            :currency="currencyCode ?? ''"
            :field-id="fieldId"
            :error-of="errorOf"
            :warning-of="warningOf"
            :rate="view('ratePercent')"
            :rate-hint="hint('ratePercent')"
            @add="addStep"
            @remove="removeStep"
        />
        <div class="program-form__row">
            <div v-if="!view('limitPerParticipant').hidden" class="program-form__limit">
                <MvFormField
                    :id="fieldId('eachLimit')"
                    :label="t('commercialTerms.programs.form.limitEach')"
                    :error="errorOf('eachLimit')"
                    :required="limitRequired('limitPerParticipant')"
                >
                    <MvInput
                        v-model="form.eachLimit"
                        :error="!!errorOf('eachLimit')"
                        inputmode="decimal"
                        :disabled="form.noEachLimit || view('limitPerParticipant').locked"
                    />
                    <TemplateHint :text="hint('limitPerParticipant')" />
                </MvFormField>
                <MvCheckbox
                    v-model="form.noEachLimit"
                    :label="t('commercialTerms.programs.form.noLimit')"
                    :disabled="
                        view('limitPerParticipant').locked || limitRequired('limitPerParticipant')
                    "
                />
            </div>
            <div v-if="!view('limitProgram').hidden" class="program-form__limit">
                <MvFormField
                    :id="fieldId('totalLimit')"
                    :label="t('commercialTerms.programs.form.limitProgram')"
                    :error="errorOf('totalLimit')"
                    :required="limitRequired('limitProgram')"
                >
                    <MvInput
                        v-model="form.totalLimit"
                        :error="!!errorOf('totalLimit')"
                        inputmode="decimal"
                        :disabled="form.noTotalLimit || view('limitProgram').locked"
                    />
                    <TemplateHint :text="hint('limitProgram')" />
                </MvFormField>
                <MvCheckbox
                    v-model="form.noTotalLimit"
                    :label="t('commercialTerms.programs.form.noLimit')"
                    :disabled="view('limitProgram').locked || limitRequired('limitProgram')"
                />
            </div>
        </div>
        <div class="program-form__row">
            <MvFormField
                :id="fieldId('goalKind')"
                :label="t('commercialTerms.programs.form.goalKind')"
                :error="errorOf('goalKind')"
                required
            >
                <MvSelect
                    v-model="form.goalKind"
                    :error="!!errorOf('goalKind')"
                    :options="goalKindOptions"
                    :disabled="!template"
                />
            </MvFormField>
            <MvFormField
                v-if="!view('goalAmount').hidden"
                :id="fieldId('goalAmount')"
                :label="t('commercialTerms.programs.form.goalAmount')"
                :error="errorOf('goalAmount')"
                :required="view('goalAmount').required"
            >
                <MvInput
                    v-model="form.goalAmount"
                    :error="!!errorOf('goalAmount')"
                    inputmode="decimal"
                    :disabled="view('goalAmount').locked"
                />
                <TemplateHint :text="hint('goalAmount')" />
            </MvFormField>
        </div>
        <MvFormField
            :id="fieldId('budgetPolicy')"
            :label="t('commercialTerms.programs.form.budgetPolicy')"
            :error="errorOf('budgetPolicy')"
            required
        >
            <MvSelect
                v-model="form.budgetPolicy"
                :error="!!errorOf('budgetPolicy')"
                :options="budgetOptions"
                :disabled="!template"
            />
        </MvFormField>
        <RebateScopeSection
            ref="participants"
            :title="t('rebateTerms.scope.participants')"
            subject-type="partner"
            owner-type="rebate-program"
            :owner-uuid="editing?.uuid"
        />
        <div class="program-form__actions">
            <MvButton native-type="submit" :loading="saving">{{
                t('partners.rebate.form.save')
            }}</MvButton>
        </div>
    </form>
</template>

<style scoped>
.program-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    max-width: 720px;
}

.program-form__row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
}

.program-form__limit {
    display: grid;
    gap: 6px;
}

.program-form__actions {
    display: flex;
    gap: 8px;
}

@media (max-width: 640px) {
    .program-form__row {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
