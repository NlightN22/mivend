<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvModal, MvNotice, MvSelect, MvTextarea } from '@mivend/ui-kit';
import { equipmentDescriptionProblem, settlementActNoteNeeded } from '../../api/contractEquipment';

const props = defineProps<{ issuing: boolean; error: string; termEnd: string | null }>();
const emit = defineEmits<{ close: []; submit: [description: string, language: string] }>();
const { t, locale } = useI18n();
const description = ref('');
const language = ref(locale.value === 'en' ? 'en' : 'ru');
const touched = ref(false);
const problem = computed(() => equipmentDescriptionProblem(description.value));
const showActNote = computed(() => settlementActNoteNeeded(props.termEnd, new Date()));
const languages = computed(() => [
    { value: 'ru', label: t('printTemplates.languages.ru') },
    { value: 'en', label: t('printTemplates.languages.en') },
]);

function submit(): void {
    touched.value = true;
    if (!problem.value) emit('submit', description.value, language.value);
}
</script>

<template>
    <MvModal
        :close-label="t('contracts.card.close')"
        :title="t('contracts.equipment.annex.title')"
        @close="emit('close')"
    >
        <div class="annex">
            <p class="annex__hint">{{ t('contracts.equipment.annex.dialogHint') }}</p>
            <MvFormField
                :label="t('contracts.equipment.annex.description')"
                :error="touched && problem ? t(`contracts.equipment.annex.problem.${problem}`) : ''"
            >
                <MvTextarea
                    v-model="description"
                    :rows="6"
                    :maxlength="4000"
                    :error="touched && !!problem"
                    data-testid="annex-description"
                />
            </MvFormField>
            <MvFormField :label="t('contracts.equipment.annex.language')">
                <MvSelect v-model="language" :options="languages" data-testid="annex-language" />
                <p class="annex__hint">{{ t('contracts.equipment.annex.languageHint') }}</p>
            </MvFormField>
            <MvNotice v-if="showActNote" variant="info" data-testid="annex-settlement-note">{{
                t('contracts.equipment.annex.settlementActNote')
            }}</MvNotice>
            <MvNotice v-if="error" variant="error" data-testid="annex-error">{{ error }}</MvNotice>
            <div class="annex__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('contracts.renew.cancel')
                }}</MvButton>
                <MvButton
                    native-type="button"
                    :loading="issuing"
                    data-testid="annex-confirm"
                    @click="submit"
                    >{{ t('contracts.equipment.annex.issue') }}</MvButton
                >
            </div>
        </div>
    </MvModal>
</template>

<style scoped>
.annex {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
}

.annex__hint {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.annex__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
