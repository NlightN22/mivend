<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvInput, MvSelect } from '@mivend/ui-kit';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';
import { emptyRule, type FieldDef, type FieldRuleForm } from '../../utils/mechanismTemplate';

const props = defineProps<{
    fields: FieldDef[];
    presences: string[];
    // The codes a default interval may be picked from.
    intervals: string[];
    disabled?: boolean;
}>();
const rules = defineModel<Record<string, FieldRuleForm>>({ required: true });
const { t } = useI18n();
const { code } = useMechanismTemplateLabels();

const presenceOptions = computed(() => [
    { value: '', label: t('mechanismTemplate.form.notConfigured') },
    ...props.presences.map(p => ({ value: p, label: code('presence', p) })),
]);
const intervalOptions = computed(() => [
    { value: '', label: t('mechanismTemplate.form.notConfigured') },
    ...props.intervals.map(i => ({ value: i, label: code('interval', i) })),
]);
const rule = (field: string): FieldRuleForm => rules.value[field] ?? emptyRule();
const patch = (field: string, change: Partial<FieldRuleForm>): void => {
    rules.value = { ...rules.value, [field]: { ...rule(field), ...change } };
};
const numeric = (def: FieldDef): boolean => ['percent', 'money', 'number'].includes(def.type);
</script>

<template>
    <div class="field-rules">
        <fieldset v-for="def in fields" :key="def.code" class="field-rules__row">
            <legend>{{ code('field', def.code) }}</legend>
            <MvFormField :label="t('mechanismTemplate.form.presence')">
                <MvSelect
                    :model-value="rule(def.code).presence"
                    :options="presenceOptions"
                    :disabled="disabled"
                    @update:model-value="patch(def.code, { presence: $event })"
                />
            </MvFormField>
            <template v-if="rule(def.code).presence && def.type !== 'period'">
                <MvFormField :label="t('mechanismTemplate.form.defaultValue')">
                    <MvSelect
                        v-if="def.code === 'settlementInterval'"
                        :model-value="rule(def.code).value"
                        :options="intervalOptions"
                        :disabled="disabled"
                        @update:model-value="patch(def.code, { value: $event })"
                    />
                    <MvInput
                        v-else
                        :model-value="rule(def.code).value"
                        :inputmode="numeric(def) ? 'decimal' : 'text'"
                        :disabled="disabled"
                        @update:model-value="patch(def.code, { value: $event })"
                    />
                </MvFormField>
                <template v-if="numeric(def)">
                    <MvFormField :label="t('mechanismTemplate.form.min')">
                        <MvInput
                            :model-value="rule(def.code).min"
                            inputmode="decimal"
                            :disabled="disabled"
                            @update:model-value="patch(def.code, { min: $event })"
                        />
                    </MvFormField>
                    <MvFormField :label="t('mechanismTemplate.form.max')">
                        <MvInput
                            :model-value="rule(def.code).max"
                            inputmode="decimal"
                            :disabled="disabled"
                            @update:model-value="patch(def.code, { max: $event })"
                        />
                    </MvFormField>
                </template>
            </template>
        </fieldset>
    </div>
</template>

<style scoped>
.field-rules {
    display: flex;
    flex-direction: column;
    gap: 10px;
}
.field-rules__row {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
    gap: 8px 12px;
    margin: 0;
    padding: 0;
    border: 0;
}
.field-rules__row legend {
    padding: 0 0 4px;
    font-weight: 600;
    font-size: 14px;
}
</style>
