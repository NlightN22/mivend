<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import type { RebateAgreement, RebateTemplate } from '../../api/rebate';
import { useCurrency } from '../../composables/useCurrency';
import { useFormIssueView } from '../../composables/useFormIssueView';
import { useRebateDraftForm } from '../../composables/useRebateDraftForm';
import { useRebateGoal, type RebateGoalMode } from '../../composables/useRebateGoal';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
import { useAuthStore } from '../../stores/auth';
import FormDraftNotice from './FormDraftNotice.vue';
import RebateFormSummary from './RebateFormSummary.vue';
import RebateGoalSection from './RebateGoalSection.vue';
import RebateScaleEditor from './RebateScaleEditor.vue';

const props = defineProps<{
    partnerUuid: string;
    commitments: CommitmentOption[];
    commitmentsLoading: boolean;
    commitmentsFailed: boolean;
    templates: RebateTemplate[];
    editing: RebateAgreement | null;
}>();
const emit = defineEmits<{ saved: [uuid: string]; sent: [uuid: string] }>();
const { t, te } = useI18n();
const { currencyCode } = useCurrency();
const auth = useAuthStore();
const {
    form,
    template,
    saving,
    error,
    restored,
    discardRestored,
    addStep,
    removeStep,
    submit,
    saveAndSend,
} = useRebateDraftForm(
    toRef(props, 'partnerUuid'),
    currencyCode,
    toRef(props, 'templates'),
    props.editing,
    () => auth.administrator?.id ?? null,
);
const goal = useRebateGoal(form, toRef(props, 'commitments'));
const discard = (): void => {
    discardRestored();
    goal.reset();
};

const templateName = (tpl: RebateTemplate, index: number): string => {
    if (tpl.name) return tpl.name;
    return te(`partners.rebate.templateNames.${tpl.key}`)
        ? t(`partners.rebate.templateNames.${tpl.key}`)
        : t('partners.rebate.form.templateN', { n: index + 1 });
};
const choose = { value: '', label: t('partners.rebate.form.choose') };
const templateOptions = computed(() => [
    choose,
    ...props.templates
        .filter(x => x.current)
        .map((x, i) => ({ value: x.uuid, label: templateName(x, i) })),
]);
const metricOptions = computed(() => [
    choose,
    ...(template.value?.metrics ?? []).map(m => ({
        value: m,
        label: t(`partners.rebate.metric.${m}`),
    })),
]);
const intervalOptions = computed(() => [
    choose,
    ...(template.value?.intervals ?? []).map(i => ({
        value: i,
        label: t(`partners.rebate.interval.${i}`),
    })),
]);
const FIELD_LABELS: Record<string, string> = {
    template: 'partners.rebate.form.template',
    periodFrom: 'partners.rebate.form.periodFrom',
    periodTo: 'partners.rebate.form.periodTo',
    interval: 'partners.rebate.form.interval',
    metric: 'partners.rebate.form.metric',
    limit: 'partners.rebate.form.limit',
    scale: 'partners.rebate.form.scale',
    goal: 'rebatePages.goal.title',
    goalAmount: 'partners.rebate.form.goal',
};
const { fieldId, head, fillItems, financialItems, errorOf, warningOf } = useFormIssueView(error, {
    idPrefix: 'rebate-field',
    errorsPrefix: 'partners.rebate.errors',
    issuesPrefix: 'partners.rebate.issues',
    fieldLabel: field => t(FIELD_LABELS[field]),
});
const advancedOpen = computed(
    () => !!form.value.limit || !!errorOf('metric') || !!errorOf('limit'),
);

async function save(): Promise<void> {
    const saved = await submit();
    if (saved) emit('saved', saved.uuid);
}
async function send(): Promise<void> {
    const saved = await saveAndSend();
    if (saved) emit('sent', saved.uuid);
}
</script>

<template>
    <form class="rebate-form" novalidate data-testid="rebate-draft-form" @submit.prevent="save">
        <FormDraftNotice v-if="restored" :disabled="saving" @discard="discard" />
        <RebateFormSummary
            :head="head"
            :fill="fillItems"
            :financial="financialItems"
            data-testid="rebate-form-error"
        />
        <MvFormField
            :id="fieldId('template')"
            :label="t('partners.rebate.form.template')"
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
        <RebateGoalSection
            :mode="goal.mode.value"
            :commitments="commitments"
            :chosen="goal.chosen.value"
            :commitment-uuid="form.goalCommitmentUuid"
            :amount="form.goalAmount"
            :currency="currencyCode ?? ''"
            :loading="commitmentsLoading"
            :failed="commitmentsFailed"
            :field-id="fieldId"
            :error-of="errorOf"
            @update:mode="goal.setMode($event as RebateGoalMode)"
            @update:commitment-uuid="goal.choose($event)"
            @update:amount="form.goalAmount = $event"
        />
        <div class="rebate-form__row">
            <MvFormField
                :id="fieldId('periodFrom')"
                :label="t('partners.rebate.form.periodFrom')"
                :error="errorOf('periodFrom')"
                required
            >
                <MvDateField
                    v-model="form.periodFrom"
                    :error="!!errorOf('periodFrom')"
                    :disabled="goal.periodLocked.value"
                />
            </MvFormField>
            <MvFormField
                :id="fieldId('periodTo')"
                :label="t('partners.rebate.form.periodTo')"
                :error="errorOf('periodTo')"
                required
            >
                <MvDateField
                    v-model="form.periodTo"
                    :error="!!errorOf('periodTo')"
                    :disabled="goal.periodLocked.value"
                />
            </MvFormField>
        </div>
        <RebateScaleEditor
            :steps="form.steps"
            :currency="currencyCode ?? ''"
            :field-id="fieldId"
            :error-of="errorOf"
            :warning-of="warningOf"
            @add="addStep"
            @remove="removeStep"
        />
        <MvFormField
            :id="fieldId('interval')"
            :label="t('partners.rebate.form.interval')"
            :error="errorOf('interval')"
            required
        >
            <MvSelect
                v-model="form.settlementInterval"
                :error="!!errorOf('interval')"
                :options="intervalOptions"
                :disabled="!template"
            />
        </MvFormField>
        <details class="rebate-form__advanced" :open="advancedOpen">
            <summary>{{ t('rebatePages.agreement.advanced') }}</summary>
            <div class="rebate-form__row">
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
                    :id="fieldId('limit')"
                    :label="t('partners.rebate.form.limit')"
                    :error="errorOf('limit')"
                >
                    <MvInput v-model="form.limit" :error="!!errorOf('limit')" inputmode="decimal" />
                </MvFormField>
            </div>
        </details>
        <div class="rebate-form__actions">
            <MvButton native-type="submit" variant="secondary" :loading="saving">{{
                t('partners.rebate.form.save')
            }}</MvButton>
            <MvButton native-type="button" :disabled="saving" @click="send">{{
                t('partners.rebate.actions.submit')
            }}</MvButton>
        </div>
    </form>
</template>

<style scoped>
.rebate-form {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    max-width: 720px;
}

.rebate-form__row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    margin-top: 12px;
}

.rebate-form__advanced summary {
    cursor: pointer;
    font-weight: 600;
}

.rebate-form__actions {
    display: flex;
    gap: 8px;
}

@media (max-width: 640px) {
    .rebate-form__row {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
