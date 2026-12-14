<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateField, MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { RebateAgreement, RebateTemplate } from '../../api/rebate';
import { useCurrency } from '../../composables/useCurrency';
import { useRebateDraftForm } from '../../composables/useRebateDraftForm';
import { useRebateGoal, type RebateGoalMode } from '../../composables/useRebateGoal';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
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
const { form, template, saving, error, addStep, removeStep, submit, saveAndSend } =
    useRebateDraftForm(
        toRef(props, 'partnerUuid'),
        currencyCode,
        toRef(props, 'templates'),
        props.editing,
    );
const goal = useRebateGoal(form, toRef(props, 'commitments'));

const templateName = (key: string, index: number): string =>
    te(`partners.rebate.templateNames.${key}`)
        ? t(`partners.rebate.templateNames.${key}`)
        : t('partners.rebate.form.templateN', { n: index + 1 });
const choose = { value: '', label: t('partners.rebate.form.choose') };
const templateOptions = computed(() => [
    choose,
    ...props.templates.map((x, i) => ({ value: x.uuid, label: templateName(x.key, i) })),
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
const advancedOpen = computed(
    () => !!form.value.limit || (error.value?.issues ?? []).some(i => /METRIC|LIMIT/.test(i)),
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
        <MvNotice v-if="errorText" variant="warning" data-testid="rebate-form-error">{{
            errorText
        }}</MvNotice>
        <MvFormField :label="t('partners.rebate.form.template')" required>
            <MvSelect
                v-model="form.templateUuid"
                :options="templateOptions"
                :disabled="!!editing"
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
            @update:mode="goal.setMode($event as RebateGoalMode)"
            @update:commitment-uuid="goal.choose($event)"
            @update:amount="form.goalAmount = $event"
        />
        <div class="rebate-form__row">
            <MvFormField :label="t('partners.rebate.form.periodFrom')" required>
                <MvDateField v-model="form.periodFrom" :disabled="goal.periodLocked.value" />
            </MvFormField>
            <MvFormField :label="t('partners.rebate.form.periodTo')" required>
                <MvDateField v-model="form.periodTo" :disabled="goal.periodLocked.value" />
            </MvFormField>
        </div>
        <RebateScaleEditor
            :steps="form.steps"
            :currency="currencyCode ?? ''"
            @add="addStep"
            @remove="removeStep"
        />
        <MvFormField :label="t('partners.rebate.form.interval')" required>
            <MvSelect
                v-model="form.settlementInterval"
                :options="intervalOptions"
                :disabled="!template"
            />
        </MvFormField>
        <details class="rebate-form__advanced" :open="advancedOpen">
            <summary>{{ t('rebatePages.agreement.advanced') }}</summary>
            <div class="rebate-form__row">
                <MvFormField :label="t('partners.rebate.form.metric')" required>
                    <MvSelect
                        v-model="form.metric"
                        :options="metricOptions"
                        :disabled="!template"
                    />
                </MvFormField>
                <MvFormField :label="t('partners.rebate.form.limit')">
                    <MvInput v-model="form.limit" inputmode="decimal" />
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
