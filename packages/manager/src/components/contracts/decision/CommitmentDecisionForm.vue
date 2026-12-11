<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel, MvSelect } from '@mivend/ui-kit';
import { COMMITMENT_RESOLUTIONS } from '../../../api/contractCommitments';
import type { CommitmentDecisionState } from '../../../composables/useCommitmentDecision';

const props = defineProps<{ state: CommitmentDecisionState }>();
defineEmits<{ submit: [] }>();
const { t } = useI18n();

const options = computed(() => [
    { value: '', label: t('commitmentDecision.form.choose') },
    ...COMMITMENT_RESOLUTIONS.map(value => ({
        value,
        label: t(`commitmentDecision.form.resolutions.${value}`),
    })),
]);
const hint = computed(() =>
    props.state.resolution.value
        ? t(`commitmentDecision.form.hints.${props.state.resolution.value}`)
        : '',
);
</script>

<template>
    <MvPanel :title="t('commitmentDecision.form.title')">
        <form class="decision-form" data-testid="decision-form" @submit.prevent="$emit('submit')">
            <MvFormField :label="t('commitmentDecision.form.resolution')" required>
                <MvSelect v-model="state.resolution.value" :options="options" />
            </MvFormField>
            <p v-if="hint" class="decision-form__hint" data-testid="decision-hint">{{ hint }}</p>
            <MvFormField
                :label="t('commitmentDecision.form.reason')"
                :error="
                    state.submitted.value && state.reasonMissing.value
                        ? t('commitmentDecision.form.reasonRequired')
                        : undefined
                "
            >
                <MvInput
                    v-model="state.reason.value"
                    :maxlength="2000"
                    :placeholder="t('commitmentDecision.form.reasonHint')"
                />
            </MvFormField>
            <MvNotice v-if="state.failure.value" variant="error">{{
                state.failure.value
            }}</MvNotice>
            <div class="decision-form__actions">
                <MvButton
                    native-type="submit"
                    :loading="state.saving.value"
                    :disabled="!state.resolution.value"
                    data-testid="decision-submit"
                    >{{ t('commitmentDecision.form.submit') }}</MvButton
                >
            </div>
        </form>
    </MvPanel>
</template>

<style scoped>
.decision-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
}

.decision-form__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.decision-form__actions {
    display: flex;
    justify-content: flex-end;
}
</style>
