import { computed, onMounted, ref, watch } from 'vue';
import {
    fetchDocumentTemplates,
    type DocumentTemplate,
    type DocumentTemplateKind,
    type DocumentTemplateOptions,
} from '../api/documentTemplates';
import {
    applyTemplate,
    fieldState,
    replacedByTemplate,
    type TemplateFieldState,
    type TemplateForm,
    type TemplateKeys,
} from '../utils/documentTemplate';

export interface TemplatedForm {
    templateUuid: string;
    benefitType?: string;
}

// The published templates the caller may use, and what the chosen one does to the form.
export function useDocumentTemplate(
    kind: DocumentTemplateKind,
    form: TemplatedForm,
    keys: TemplateKeys,
) {
    const options = ref<DocumentTemplateOptions>({ required: false, templates: [] });
    const failed = ref(false);
    const loaded = ref(false);
    // A saved document named a version that is no longer offered.
    const outdated = ref(false);
    // Fields whose values the last applied template replaced, shown so nothing is lost silently.
    const replaced = ref<string[]>([]);
    const selected = computed<DocumentTemplate | null>(
        () => options.value.templates.find(t => t.uuid === form.templateUuid) ?? null,
    );
    const benefitType = (): string => form.benefitType ?? 'additional-discount';

    function apply(): void {
        const template = selected.value;
        if (!template) return;
        if (form.benefitType && !template.benefitTypes.includes(form.benefitType)) {
            form.benefitType = template.benefitTypes[0];
        }
        const values = form as unknown as TemplateForm;
        replaced.value = replacedByTemplate(template, keys, values, benefitType());
        applyTemplate(template, keys, values, benefitType());
    }

    watch(
        () => [form.templateUuid, form.benefitType, loaded.value],
        () => {
            if (!loaded.value) return;
            replaced.value = [];
            if (form.templateUuid && !selected.value) {
                outdated.value = true;
                form.templateUuid = '';
                return;
            }
            apply();
        },
    );

    onMounted(async () => {
        try {
            options.value = await fetchDocumentTemplates(kind);
            loaded.value = true;
        } catch (e) {
            console.warn('[templates] could not load the templates:', e);
            failed.value = true;
        }
    });

    const state = (field: string): TemplateFieldState => fieldState(selected.value, field);
    return { options, selected, failed, loaded, outdated, replaced, state, apply };
}

export type DocumentTemplateState = ReturnType<typeof useDocumentTemplate>;
