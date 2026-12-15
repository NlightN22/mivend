<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvSelect } from '@mivend/ui-kit';
import type { DocumentTemplateState } from '../../composables/useDocumentTemplate';
import { useMechanismTemplateLabels } from '../../composables/useMechanismTemplateLabels';

const props = defineProps<{ state: DocumentTemplateState; error?: string }>();
const uuid = defineModel<string>({ required: true });
const { t } = useI18n();
const labels = useMechanismTemplateLabels();

const { options, selected, failed, outdated, loaded, replaced } = props.state;
const replacedNames = computed(() => replaced.value.map(f => labels.code('field', f)).join(', '));
const purpose = computed(() => (selected.value ? labels.templatePurpose(selected.value) : ''));
const choices = computed(() => [
    { value: '', label: t('documentTemplates.choose') },
    ...options.value.templates.map(tpl => ({
        value: tpl.uuid,
        label: `${labels.templateName(tpl)} (v${tpl.version})`,
    })),
]);
</script>

<template>
    <MvNotice v-if="failed" variant="error">{{ t('documentTemplates.loadFailed') }}</MvNotice>
    <MvNotice v-else-if="loaded && options.required && !options.templates.length" variant="warning">
        {{ t('documentTemplates.noneAllowed') }}
    </MvNotice>
    <div v-else-if="options.templates.length" class="document-template" data-field="templateUuid">
        <MvNotice v-if="outdated" variant="warning">{{ t('documentTemplates.outdated') }}</MvNotice>
        <MvFormField
            :label="t('documentTemplates.label')"
            :error="error"
            :required="options.required"
        >
            <MvSelect
                v-model="uuid"
                :title="t('documentTemplates.label')"
                :error="!!error"
                :options="choices"
                data-testid="document-template"
            />
        </MvFormField>
        <p v-if="purpose" class="document-template__purpose">{{ purpose }}</p>
        <MvNotice v-if="replaced.length" variant="warning" data-testid="template-replaced">{{
            t('documentTemplates.replaced', { fields: replacedNames })
        }}</MvNotice>
    </div>
</template>

<style scoped>
.document-template {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
}

.document-template__purpose {
    margin: 0;
    font-size: 12px;
    color: var(--app-text-grey);
    overflow-wrap: anywhere;
}
</style>
