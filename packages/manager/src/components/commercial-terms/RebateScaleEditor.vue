<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice } from '@mivend/ui-kit';
import type { RebateStepForm } from '../../utils/rebateDraft';
import type { FieldView } from '../../utils/templateTerms';
import TemplateHint from './TemplateHint.vue';

defineProps<{
    steps: RebateStepForm[];
    currency: string;
    fieldId: (field: string) => string;
    errorOf: (field: string) => string;
    warningOf: (field: string) => string;
    rate?: FieldView;
    rateHint?: string;
    // Another document using the same editor names its own scale.
    labels?: { legend: string; hint: string; threshold: string; rate: string };
    disabled?: boolean;
    maxSteps?: number;
    compact?: boolean;
}>();
const emit = defineEmits<{ add: []; remove: [index: number] }>();
const { t } = useI18n();
</script>

<template>
    <fieldset :id="fieldId('scale')" class="rebate-scale-editor">
        <legend v-if="(labels?.legend ?? 'x') !== ''">
            {{ labels?.legend ?? t('partners.rebate.form.scale') }}
        </legend>
        <p class="rebate-scale-editor__hint">
            {{ labels?.hint ?? t('partners.rebate.form.scaleHint', { currency }) }}
        </p>
        <TemplateHint :text="rateHint ? t('rebateTerms.range.rate', { range: rateHint }) : ''" />
        <MvNotice v-if="errorOf('scale')" variant="error">{{ errorOf('scale') }}</MvNotice>
        <MvNotice v-if="warningOf('scale')" variant="warning">{{ warningOf('scale') }}</MvNotice>
        <div
            v-for="(step, i) in steps"
            :key="i"
            class="rebate-scale-editor__step"
            data-testid="rebate-step"
        >
            <MvFormField
                :id="fieldId(`step-${i}-threshold`)"
                :label="labels?.threshold ?? t('partners.rebate.form.stepFrom')"
                :error="errorOf(`step-${i}-threshold`)"
            >
                <MvInput
                    v-model="step.threshold"
                    :size="compact ? 'sm' : 'md'"
                    inputmode="decimal"
                    :error="!!errorOf(`step-${i}-threshold`)"
                    :disabled="disabled"
                />
            </MvFormField>
            <MvFormField
                v-if="!rate?.hidden"
                :id="fieldId(`step-${i}-rate`)"
                :label="labels?.rate ?? t('partners.rebate.form.stepRate')"
                :error="errorOf(`step-${i}-rate`)"
            >
                <MvInput
                    v-model="step.rate"
                    :size="compact ? 'sm' : 'md'"
                    inputmode="decimal"
                    :error="!!errorOf(`step-${i}-rate`)"
                    :disabled="disabled || rate?.locked"
                />
            </MvFormField>
            <div class="rebate-scale-editor__action">
                <MvButton
                    variant="secondary"
                    :size="compact ? 'sm' : 'md'"
                    native-type="button"
                    :disabled="disabled || steps.length < 2"
                    @click="emit('remove', i)"
                    >{{ t('partners.rebate.form.removeStep') }}</MvButton
                >
            </div>
        </div>
        <MvButton
            variant="secondary"
            :size="compact ? 'sm' : 'md'"
            native-type="button"
            :disabled="disabled || (!!maxSteps && steps.length >= maxSteps)"
            @click="emit('add')"
            >{{ t('partners.rebate.form.addStep') }}</MvButton
        >
    </fieldset>
</template>

<style scoped>
.rebate-scale-editor {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
}

.rebate-scale-editor legend {
    padding: 0;
    font-weight: 600;
}

.rebate-scale-editor__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.rebate-scale-editor__step {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
    align-items: start;
    gap: 8px;
}

.rebate-scale-editor__action {
    padding-top: calc(13px * 1.3 + 7px);
}

@media (max-width: 640px) {
    .rebate-scale-editor__step {
        grid-template-columns: minmax(0, 1fr);
    }

    .rebate-scale-editor__action {
        padding-top: 0;
    }
}
</style>
