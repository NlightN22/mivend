<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvDateField,
    MvFormField,
    MvInput,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import type { RebateProgram, RebateProgramTemplate } from '../../api/rebateProgram';
import { useCurrency } from '../../composables/useCurrency';
import { useRebateProgramForm } from '../../composables/useRebateProgramForm';
import { codeLabel, programErrorText } from '../../utils/rebateProgramView';
import RebateScaleEditor from '../partners/RebateScaleEditor.vue';

const props = defineProps<{ templates: RebateProgramTemplate[]; editing: RebateProgram | null }>();
const emit = defineEmits<{ saved: [uuid: string] }>();
const { t, te } = useI18n();
const { currencyCode } = useCurrency();
const { form, template, saving, error, addStep, removeStep, submit } = useRebateProgramForm(
    currencyCode,
    toRef(props, 'templates'),
    props.editing,
);

const options = (prefix: string, codes: string[]): { value: string; label: string }[] => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...codes.map(code => ({ value: code, label: codeLabel(t, te, prefix, code) })),
];
const templateOptions = computed(() => [
    { value: '', label: t('partners.rebate.form.choose') },
    ...props.templates.map(x => ({
        value: x.uuid,
        label: codeLabel(t, te, 'commercialTerms.programs.templateNames', x.key),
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
const errorText = computed(() => (error.value ? programErrorText(t, te, error.value) : ''));

async function save(): Promise<void> {
    const saved = await submit();
    if (saved) emit('saved', saved.uuid);
}
</script>

<template>
    <form class="program-form" novalidate data-testid="rebate-program-form" @submit.prevent="save">
        <MvFormField :label="t('commercialTerms.programs.form.template')" required>
            <MvSelect
                v-model="form.templateUuid"
                :options="templateOptions"
                :disabled="!!editing"
            />
        </MvFormField>
        <div class="program-form__row">
            <MvFormField :label="t('partners.rebate.form.periodFrom')" required>
                <MvDateField v-model="form.periodFrom" />
            </MvFormField>
            <MvFormField :label="t('partners.rebate.form.periodTo')" required>
                <MvDateField v-model="form.periodTo" />
            </MvFormField>
        </div>
        <div class="program-form__row">
            <MvFormField :label="t('partners.rebate.form.metric')" required>
                <MvSelect v-model="form.metric" :options="metricOptions" :disabled="!template" />
            </MvFormField>
            <MvFormField :label="t('partners.rebate.form.interval')" required>
                <MvSelect
                    v-model="form.settlementInterval"
                    :options="intervalOptions"
                    :disabled="!template"
                />
            </MvFormField>
        </div>
        <RebateScaleEditor
            :steps="form.steps"
            :currency="currencyCode ?? ''"
            @add="addStep"
            @remove="removeStep"
        />
        <div class="program-form__row">
            <div class="program-form__limit">
                <MvFormField :label="t('commercialTerms.programs.form.limitEach')">
                    <MvInput
                        v-model="form.eachLimit"
                        inputmode="decimal"
                        :disabled="form.noEachLimit"
                    />
                </MvFormField>
                <MvCheckbox
                    v-model="form.noEachLimit"
                    :label="t('commercialTerms.programs.form.noLimit')"
                />
            </div>
            <div class="program-form__limit">
                <MvFormField :label="t('commercialTerms.programs.form.limitProgram')">
                    <MvInput
                        v-model="form.totalLimit"
                        inputmode="decimal"
                        :disabled="form.noTotalLimit"
                    />
                </MvFormField>
                <MvCheckbox
                    v-model="form.noTotalLimit"
                    :label="t('commercialTerms.programs.form.noLimit')"
                />
            </div>
        </div>
        <div class="program-form__row">
            <MvFormField :label="t('commercialTerms.programs.form.goalKind')" required>
                <MvSelect
                    v-model="form.goalKind"
                    :options="goalKindOptions"
                    :disabled="!template"
                />
            </MvFormField>
            <MvFormField :label="t('commercialTerms.programs.form.goalAmount')">
                <MvInput v-model="form.goalAmount" inputmode="decimal" />
            </MvFormField>
        </div>
        <MvFormField :label="t('commercialTerms.programs.form.budgetPolicy')" required>
            <MvSelect v-model="form.budgetPolicy" :options="budgetOptions" :disabled="!template" />
        </MvFormField>
        <MvNotice v-if="errorText" variant="warning" data-testid="program-form-error">{{
            errorText
        }}</MvNotice>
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
