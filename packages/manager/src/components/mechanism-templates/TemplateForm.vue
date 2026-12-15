<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvCheckbox, MvFormField, MvInput, MvPanel, MvSelect, MvTextarea } from '@mivend/ui-kit';
import type { MechanismTemplateOptions } from '../../api/mechanismTemplate';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { fieldsFor, mechanicsFor, type TemplateForm } from '../../utils/mechanismTemplate';
import { ladderErrors } from '../../utils/ladderForm';
import LadderFields from '../marketing/LadderFields.vue';
import TemplateCheckGroup from './TemplateCheckGroup.vue';
import TemplateFieldRules from './TemplateFieldRules.vue';

const props = defineProps<{
    options: MechanismTemplateOptions;
    namePlaceholder: string;
    nameError?: string;
    disabled?: boolean;
}>();
const form = defineModel<TemplateForm>('form', { required: true });
const { t } = useI18n();
const { code, roleName } = useMechanismTemplateLabels();

const choices = (group: string, codes: readonly string[]) =>
    codes.map(value => ({ value, label: code(group, value) }));
const rebate = computed(() => form.value.mechanics.includes('rebate'));
const threshold = computed(() => form.value.mechanics.includes('volume-threshold'));
// A draft being typed is not told that empty fields are required.
const ladderHints = computed(() =>
    Object.fromEntries(
        Object.entries(ladderErrors(form.value.ladder)).filter(([, code]) => code !== 'required'),
    ),
);
const program = computed(() => form.value.documentKinds.includes('rebate-program'));
const fields = computed(() => fieldsFor(props.options.fields, form.value.documentKinds));
// A chosen mechanic that the chosen documents cannot carry stays visible so it can be unticked.
const mechanics = computed(() => {
    const allowed = mechanicsFor(props.options, form.value.documentKinds);
    return choices(
        'mechanic',
        props.options.mechanics.filter(
            m => allowed.includes(m) || form.value.mechanics.includes(m),
        ),
    );
});
const roles = computed(() =>
    props.options.roles.map(r => ({ value: r.code, label: roleName(r.code) })),
);
</script>

<template>
    <div class="template-form">
        <MvPanel :title="t('mechanismTemplate.form.main')">
            <div class="template-form__section">
                <MvFormField :label="t('mechanismTemplate.form.name')" :error="nameError">
                    <MvInput
                        v-model="form.name"
                        :placeholder="namePlaceholder"
                        :maxlength="200"
                        :error="!!nameError"
                        :disabled="disabled"
                    />
                </MvFormField>
                <MvFormField :label="t('mechanismTemplate.form.purpose')">
                    <MvTextarea v-model="form.purpose" :maxlength="2000" :disabled="disabled" />
                </MvFormField>
                <MvFormField :label="t('mechanismTemplate.form.documents')">
                    <TemplateCheckGroup
                        v-model="form.documentKinds"
                        :options="choices('documentKind', options.documentKinds)"
                        :disabled="disabled"
                    />
                </MvFormField>
                <MvFormField :label="t('mechanismTemplate.form.mechanics')">
                    <TemplateCheckGroup
                        v-model="form.mechanics"
                        :options="mechanics"
                        :disabled="disabled"
                    />
                </MvFormField>
            </div>
        </MvPanel>
        <MvPanel v-if="rebate" :title="t('mechanismTemplate.form.rebate')">
            <div class="template-form__section">
                <MvFormField :label="t('mechanismTemplate.form.metrics')">
                    <TemplateCheckGroup
                        v-model="form.metrics"
                        :options="choices('metric', options.metrics)"
                        :disabled="disabled"
                    />
                </MvFormField>
                <MvFormField :label="t('mechanismTemplate.form.intervals')">
                    <TemplateCheckGroup
                        v-model="form.intervals"
                        :options="choices('interval', options.intervals)"
                        :disabled="disabled"
                    />
                </MvFormField>
                <template v-if="program">
                    <MvFormField :label="t('mechanismTemplate.form.goalKinds')">
                        <TemplateCheckGroup
                            v-model="form.goalKinds"
                            :options="choices('goalKind', options.goalKinds)"
                            :disabled="disabled"
                        />
                    </MvFormField>
                    <MvFormField :label="t('mechanismTemplate.form.budgetPolicies')">
                        <TemplateCheckGroup
                            v-model="form.budgetPolicies"
                            :options="choices('budgetPolicy', options.budgetPolicies)"
                            :disabled="disabled"
                        />
                    </MvFormField>
                    <MvFormField :label="t('mechanismTemplate.form.joiningModes')">
                        <TemplateCheckGroup
                            v-model="form.joiningModes"
                            :options="choices('joiningMode', options.joiningModes)"
                            :disabled="disabled"
                        />
                    </MvFormField>
                </template>
            </div>
        </MvPanel>
        <MvPanel v-if="threshold" :title="t('marketing.ladder.scale')">
            <div class="template-form__section">
                <MvCheckbox
                    v-model="form.withLadder"
                    :label="t('mechanismTemplate.form.withLadder')"
                    :disabled="disabled"
                />
                <template v-if="form.withLadder">
                    <MvCheckbox
                        v-model="form.ladderLocked"
                        :label="t('mechanismTemplate.form.ladderLocked')"
                        :disabled="disabled"
                    />
                    <LadderFields
                        id-prefix="template-ladder"
                        hide-legend
                        :ladder="form.ladder"
                        :errors="ladderHints"
                        :disabled="disabled"
                    />
                </template>
            </div>
        </MvPanel>
        <MvPanel v-if="fields.length" :title="t('mechanismTemplate.form.fields')">
            <TemplateFieldRules
                v-model="form.rules"
                :fields="fields"
                :presences="options.presences"
                :intervals="form.intervals.length ? form.intervals : options.intervals"
                :disabled="disabled"
            />
        </MvPanel>
        <MvPanel :title="t('mechanismTemplate.form.control')">
            <div class="template-form__section">
                <MvFormField :label="t('mechanismTemplate.form.roles')">
                    <p class="template-form__hint">{{ t('mechanismTemplate.form.rolesHint') }}</p>
                    <TemplateCheckGroup
                        v-model="form.allowedRoles"
                        :options="roles"
                        :disabled="disabled"
                    />
                </MvFormField>
                <MvFormField :label="t('mechanismTemplate.form.controlLevel')">
                    <MvSelect
                        v-model="form.controlLevel"
                        :options="choices('controlLevel', options.controlLevels)"
                        :disabled="disabled"
                    />
                </MvFormField>
                <MvFormField :label="t('mechanismTemplate.form.compatibility')">
                    <MvSelect
                        v-model="form.compatibility"
                        :options="choices('compatibility', options.compatibilities)"
                        :disabled="disabled"
                    />
                </MvFormField>
            </div>
        </MvPanel>
    </div>
</template>

<style scoped>
.template-form,
.template-form__section {
    display: flex;
    flex-direction: column;
    gap: 14px;
}
.template-form__hint {
    margin: 0 0 6px;
    color: var(--app-text-body2);
    font-size: 13px;
}
</style>
