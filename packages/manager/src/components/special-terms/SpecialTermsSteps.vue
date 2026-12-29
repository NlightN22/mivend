<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvSelect } from '@mivend/ui-kit';
import { fieldId } from '../../composables/specialTermsFocus';
import type { DocumentTemplate } from '../../api/documentTemplates';
import LadderFields from '../marketing/LadderFields.vue';
import { ladderErrors } from '../../utils/ladderForm';
import type { SpecialTermsFormState } from './specialTermsForm';

const props = defineProps<{ error?: string; template: DocumentTemplate | null }>();
const form = defineModel<SpecialTermsFormState>('form', { required: true });
const { t } = useI18n();

const stepErrors = computed(() => {
    if (!props.error) return {};
    const rule = props.template?.fieldRules.find(r => r.field === 'discountPercent');
    return ladderErrors(form.value.ladder, { min: rule?.min ?? null, max: rule?.max ?? null });
});
</script>

<template>
    <div class="special-terms-steps">
        <MvFormField :label="t('specialTerms.steps.mode')">
            <MvSelect
                :model-value="form.steps ? 'steps' : 'flat'"
                :title="t('specialTerms.steps.mode')"
                data-testid="special-terms-steps-mode"
                :options="[
                    { value: 'flat', label: t('specialTerms.steps.flat') },
                    { value: 'steps', label: t('specialTerms.steps.steps') },
                ]"
                @update:model-value="form.steps = $event === 'steps'"
            />
        </MvFormField>
        <div v-if="form.steps" :id="fieldId('ladder')" data-testid="special-terms-steps">
            <p class="special-terms-steps__hint">{{ t('specialTerms.steps.hint') }}</p>
            <LadderFields
                id-prefix="special-terms-ladder"
                :ladder="form.ladder"
                :errors="stepErrors"
            />
            <p v-if="error" class="special-terms-steps__error" role="alert">
                {{ t(`specialTerms.form.errors.${error}`) }}
            </p>
        </div>
    </div>
</template>

<style scoped>
.special-terms-steps {
    grid-column: 1 / -1;
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.special-terms-steps__hint {
    margin: 0 0 6px;
    font-size: 12px;
    color: var(--app-text-grey);
}

.special-terms-steps__error {
    margin: 6px 0 0;
    font-size: 12px;
    color: var(--app-danger-btn);
}
</style>
