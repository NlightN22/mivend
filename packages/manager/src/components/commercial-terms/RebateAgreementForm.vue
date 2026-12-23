<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import type { RebateAgreement, RebateTemplate } from '../../api/rebate';
import { useCurrency } from '../../composables/useCurrency';
import { useFormIssueView } from '../../composables/useFormIssueView';
import { useRebateDraftForm } from '../../composables/useRebateDraftForm';
import { useRebateGoal, type RebateGoalMode } from '../../composables/useRebateGoal';
import { useRebateTemplateOptions } from '../../composables/useRebateTemplateOptions';
import { useTemplateFields } from '../../composables/useTemplateFields';
import { agreementTermRows } from '../../utils/rebateTermsRows';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
import { useAuthStore } from '../../stores/auth';
import FormDraftNotice from './FormDraftNotice.vue';
import RebateAgreementScopes from './RebateAgreementScopes.vue';
import RebateTermsSummary from './RebateTermsSummary.vue';
import { AGREEMENT_FIELD_LABELS } from '../../utils/rebateFormLabels';
import { ASSORTMENT_METRIC } from '../../utils/rebateAssortment';
import { GROWTH_METRIC } from '../../utils/rebateGrowth';
import { FULFILMENT_METRIC } from '../../utils/rebateFulfilment';
import { VOLUME_METRIC } from '../../utils/rebateVolume';
import RebateBelowFloorField from './RebateBelowFloorField.vue';
import RebateFundingFields from './RebateFundingFields.vue';
import TemplateHint from './TemplateHint.vue';
import RebateFormSummary from './RebateFormSummary.vue';
import RebateGoalSection from './RebateGoalSection.vue';
import RebateRewardSection from './RebateRewardSection.vue';

const props = defineProps<{
    partnerUuid: string;
    commitments: CommitmentOption[];
    commitmentsLoading: boolean;
    commitmentsFailed: boolean;
    templates: RebateTemplate[];
    editing: RebateAgreement | null;
}>();
const emit = defineEmits<{ saved: [uuid: string]; sent: [uuid: string] }>();
const { t } = useI18n();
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
const fulfilling = computed(() => form.value.metric === FULFILMENT_METRIC);
const noGoal = computed(() =>
    [ASSORTMENT_METRIC, GROWTH_METRIC, VOLUME_METRIC].some(m => m === form.value.metric),
);
const discard = (): void => (discardRestored(), goal.reset());
const { templateName, templateOptions, metricOptions, intervalOptions } = useRebateTemplateOptions(
    toRef(props, 'templates'),
    template,
    () => form.value.templateUuid,
);
const { fieldId, head, fillItems, financialItems, errorOf, warningOf } = useFormIssueView(error, {
    idPrefix: 'rebate-field',
    errorsPrefix: 'partners.rebate.errors',
    issuesPrefix: 'partners.rebate.issues',
    fieldLabel: field => t(AGREEMENT_FIELD_LABELS[field]),
});
const advancedOpen = computed(
    () => !!form.value.limit || !!errorOf('metric') || !!errorOf('limit'),
);

const { view, hint } = useTemplateFields(() => template.value?.fieldRules);
watch(
    () => template.value?.uuid,
    () => goal.reset(),
);

const limitRequired = computed(() => view('limitAmount').required || !!view('limitAmount').max);
const limitLabel = computed(() =>
    limitRequired.value ? 'rebateTerms.summary.limit' : 'partners.rebate.form.limit',
);
const scopes = ref<InstanceType<typeof RebateAgreementScopes> | null>(null);
const confirming = ref(false);
const summaryRows = computed(() =>
    agreementTermRows(t, form.value, {
        template: template.value ? templateName(template.value, 0) : '—',
        commitment: goal.chosen.value?.number ?? null,
        goods: !!scopes.value?.state.goods,
        counterparties: !!scopes.value?.state.counterparties,
        currency: currencyCode.value ?? '',
        progressive: template.value?.scaleMethod === 'progressive',
    }),
);
const persist = async (uuid: string): Promise<boolean> => (await scopes.value?.save(uuid)) ?? true;

async function save(): Promise<void> {
    if (!(scopes.value?.check() ?? true)) return;
    const saved = await submit();
    if (saved && (await persist(saved.uuid))) emit('saved', saved.uuid);
}
function review(): void {
    confirming.value = scopes.value?.check() ?? true;
}
async function send(): Promise<void> {
    const saved = await saveAndSend(persist);
    confirming.value = false;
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
            v-if="!noGoal"
            :mode="fulfilling ? 'commitment' : goal.mode.value"
            :commitment-only="fulfilling"
            :commitments="commitments"
            :chosen="goal.chosen.value"
            :commitment-uuid="form.goalPartnerCommitmentUuid"
            :amount="form.goalAmount"
            :currency="currencyCode ?? ''"
            :loading="commitmentsLoading"
            :failed="commitmentsFailed"
            :field-id="fieldId"
            :error-of="errorOf"
            :goal-rule="view('goalAmount')"
            :commitment-rule="view('commitment')"
            :goal-hint="hint('goalAmount')"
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
        <RebateRewardSection
            :metric="form.metric"
            :assortment="form.assortment"
            :growth="form.growth"
            :steps="form.steps"
            :currency="currencyCode ?? ''"
            :scale-method="template?.scaleMethod"
            :field-id="fieldId"
            :error-of="errorOf"
            :warning-of="warningOf"
            :rate="view('ratePercent')"
            :rate-hint="hint('ratePercent')"
            @add="addStep"
            @remove="removeStep"
        />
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
                :disabled="!template || fulfilling || view('settlementInterval').locked"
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
                    v-if="!view('limitAmount').hidden"
                    :id="fieldId('limit')"
                    :label="t(limitLabel)"
                    :error="errorOf('limit')"
                    :required="limitRequired"
                >
                    <MvInput
                        v-model="form.limit"
                        :error="!!errorOf('limit')"
                        inputmode="decimal"
                        :disabled="view('limitAmount').locked"
                    />
                    <TemplateHint :text="hint('limitAmount')" />
                </MvFormField>
            </div>
            <RebateBelowFloorField v-model="form.funding.belowFloorAllowed" />
        </details>
        <RebateFundingFields v-model="form.funding" :id-prefix="fieldId('funding')" />
        <RebateAgreementScopes ref="scopes" :owner-uuid="editing?.uuid" :barred="fulfilling" />
        <RebateTermsSummary
            v-if="confirming"
            :rows="summaryRows"
            :busy="saving"
            @confirm="send"
            @back="confirming = false"
        />
        <div v-else class="rebate-form__actions">
            <MvButton native-type="submit" variant="secondary" :loading="saving">{{
                t('partners.rebate.form.save')
            }}</MvButton>
            <MvButton native-type="button" :disabled="saving" @click="review">{{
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
    flex-wrap: wrap;
    gap: 8px;
}

@media (max-width: 640px) {
    .rebate-form__row {
        grid-template-columns: minmax(0, 1fr);
    }
}
</style>
