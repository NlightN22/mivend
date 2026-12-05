<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel } from '@mivend/ui-kit';
import { useCreditWarningPercent } from '../../composables/useCreditWarningPercent';

const { t } = useI18n();
const { percent, save } = useCreditWarningPercent();
const draft = ref(String(percent.value));
const error = ref('');
const saving = ref(false);
watch(percent, value => (draft.value = String(value)));

async function submit(): Promise<void> {
    saving.value = true;
    error.value = '';
    try {
        await save(Number(draft.value));
    } catch (e) {
        error.value =
            e instanceof Error ? e.message : t('settingsSystem.policies.creditWarning.failed');
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <MvPanel :title="t('settingsSystem.policies.creditWarning.title')">
        <p class="credit-warning__lead">{{ t('settingsSystem.policies.creditWarning.lead') }}</p>
        <div class="credit-warning__row">
            <MvFormField :label="t('settingsSystem.policies.creditWarning.field')">
                <MvInput v-model="draft" type="number" />
            </MvFormField>
            <MvButton :disabled="saving || draft === String(percent)" @click="submit">
                {{ t('settingsSystem.policies.creditWarning.save') }}
            </MvButton>
        </div>
        <MvNotice v-if="error" variant="error">{{ error }}</MvNotice>
    </MvPanel>
</template>

<style scoped>
.credit-warning__lead {
    margin: 0 0 12px;
    color: var(--el-text-color-secondary);
    font-size: 13px;
}

.credit-warning__row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 12px;
}
</style>
