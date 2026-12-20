<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvCheckbox, MvFormField, MvInput, MvNotice, MvSelect } from '@mivend/ui-kit';
import {
    APPLIED_LIMITS,
    APPLIED_MODES,
    COMPATIBILITY_MODES,
    EXHAUSTION,
    LIMIT_TYPES,
    PRICE_STEPS,
    moveStep,
    usesAmount,
    usesPercent,
    type PolicyForm,
    type PolicyKind,
} from '../../../utils/commercialPolicyForm';

const props = defineProps<{ kind: PolicyKind; errors: Record<string, string> }>();
const form = defineModel<PolicyForm>({ required: true });
const { t } = useI18n();

const options = (values: string[], prefix: string) =>
    values.map(value => ({ value, label: t(`commercialPolicies.${prefix}.${value}`) }));
const applied = computed(() =>
    props.kind === 'compatibility'
        ? APPLIED_MODES.includes(form.value.mode)
        : APPLIED_LIMITS.includes(form.value.type),
);
const ordered = computed(() => form.value.mode === 'priority' || form.value.mode === 'stacking');
const picks = computed(
    () => form.value.mode === 'exclusive' || form.value.mode === 'group-exclusive',
);
function toggleStep(step: string, on: boolean): void {
    if (form.value.mode === 'exclusive') form.value.steps = on ? [step] : [];
    else {
        form.value.steps = on
            ? [...form.value.steps, step]
            : form.value.steps.filter(s => s !== step);
    }
}
const move = (step: string, by: -1 | 1): void => {
    form.value.stepOrder = moveStep(form.value.stepOrder, step, by);
};
</script>

<template>
    <div class="policy-rules">
        <template v-if="kind === 'compatibility'">
            <MvFormField :label="t('commercialPolicies.form.mode')" :error="errors.mode">
                <MvSelect v-model="form.mode" :options="options(COMPATIBILITY_MODES, 'mode')" />
            </MvFormField>
            <p class="policy-rules__hint">{{ t(`commercialPolicies.modeHint.${form.mode}`) }}</p>
            <MvFormField
                v-if="ordered"
                :label="t('commercialPolicies.form.stepOrder')"
                :error="errors.stepOrder"
            >
                <ol class="policy-rules__order">
                    <li v-for="(step, index) in form.stepOrder" :key="step">
                        <span>{{ t(`commercialPolicies.step.${step}`) }}</span>
                        <MvButton
                            variant="secondary"
                            size="sm"
                            native-type="button"
                            :disabled="index === 0"
                            @click="move(step, -1)"
                            >{{ t('commercialPolicies.form.up') }}</MvButton
                        >
                        <MvButton
                            variant="secondary"
                            size="sm"
                            native-type="button"
                            :disabled="index === form.stepOrder.length - 1"
                            @click="move(step, 1)"
                            >{{ t('commercialPolicies.form.down') }}</MvButton
                        >
                    </li>
                </ol>
            </MvFormField>
            <MvFormField
                v-if="picks"
                :label="t('commercialPolicies.form.steps')"
                :error="errors.steps"
            >
                <MvCheckbox
                    v-for="step in PRICE_STEPS"
                    :key="step"
                    :model-value="form.steps.includes(step)"
                    @update:model-value="toggleStep(step, Boolean($event))"
                    >{{ t(`commercialPolicies.step.${step}`) }}</MvCheckbox
                >
            </MvFormField>
            <MvFormField
                v-if="form.mode === 'cap' || form.mode === 'stacking'"
                :label="
                    t(
                        form.mode === 'cap'
                            ? 'commercialPolicies.form.capPercent'
                            : 'commercialPolicies.form.capPercentOptional',
                    )
                "
                :error="errors.capPercent"
            >
                <MvInput v-model="form.capPercent" :error="!!errors.capPercent" />
            </MvFormField>
        </template>
        <template v-else>
            <MvFormField :label="t('commercialPolicies.form.type')" :error="errors.type">
                <MvSelect v-model="form.type" :options="options(LIMIT_TYPES, 'limitType')" />
            </MvFormField>
            <MvFormField
                v-if="usesPercent(form.type)"
                :label="t('commercialPolicies.form.percent')"
                :error="errors.percent"
            >
                <MvInput v-model="form.percent" :error="!!errors.percent" />
            </MvFormField>
            <MvFormField
                v-if="usesAmount(form.type)"
                :label="t('commercialPolicies.form.amount')"
                :error="errors.amount"
            >
                <MvInput v-model="form.amount" :error="!!errors.amount" />
            </MvFormField>
            <MvFormField
                v-if="form.type === 'application-count'"
                :label="t('commercialPolicies.form.count')"
                :error="errors.count"
            >
                <MvInput v-model="form.count" :error="!!errors.count" />
            </MvFormField>
            <MvFormField
                v-if="form.type !== 'rate-cap'"
                :label="t('commercialPolicies.form.onExhaustion')"
                :error="errors.onExhaustion"
            >
                <MvSelect
                    v-model="form.onExhaustion"
                    :options="options(EXHAUSTION, 'exhaustion')"
                />
            </MvFormField>
        </template>
        <MvNotice :variant="applied ? 'info' : 'warning'" data-testid="policy-enforcement-note">
            {{ t(`commercialPolicies.enforcementNote.${applied ? 'applied' : 'notApplied'}`) }}
        </MvNotice>
    </div>
</template>

<style scoped>
.policy-rules {
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.policy-rules__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.policy-rules__order {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding-left: 20px;
}

.policy-rules__order li span {
    display: inline-block;
    min-width: 140px;
}
</style>
