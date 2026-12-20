import { computed, ref, watch, type Ref } from 'vue';
import { rebateErrorParts } from '../api/rebate';
import {
    saveProgramDraft,
    type RebateProgram,
    type RebateProgramTemplate,
} from '../api/rebateProgram';
import { pickOnlyTemplate } from '../utils/rebateDraft';
import {
    applyProgramTemplate,
    emptyProgramForm,
    programFormFrom,
    programFormToInput,
    type RebateProgramForm,
} from '../utils/rebateProgramDraft';
import { isUnreadable, programInputIssues, programServerIssues } from '../utils/rebateFormIssues';
import { fieldView } from '../utils/templateTerms';
import { emptyAssortment } from '../utils/rebateAssortment';
import { emptyGrowth } from '../utils/rebateGrowth';
import { useFormAutosave } from './useFormAutosave';
import type { FormError } from './useFormIssueView';

export function useRebateProgramForm(
    currency: Ref<string | null>,
    templates: Ref<RebateProgramTemplate[]>,
    editing: RebateProgram | null,
    userId: () => string | null = () => null,
) {
    const form = ref<RebateProgramForm>(editing ? programFormFrom(editing) : emptyProgramForm());
    const slot = (uuid: string): string => `rebate-program:${uuid}`;
    const settle = (target: RebateProgramForm): void => {
        // A form kept by the browser from before the field existed.
        target.assortment ??= emptyAssortment();
        target.growth ??= emptyGrowth();
        if (!editing)
            pickOnlyTemplate(
                target,
                templates.value.filter(t => t.current),
            );
        const tpl = templates.value.find(x => x.uuid === target.templateUuid);
        if (tpl) applyProgramTemplate(target, tpl);
    };
    const autosave = useFormAutosave({ form, userId, slot: slot(editing?.uuid ?? 'new'), settle });
    const saving = ref(false);
    const error = ref<FormError | null>(null);
    const template = computed(
        () => templates.value.find(x => x.uuid === form.value.templateUuid) ?? null,
    );

    watch(
        templates,
        list => {
            if (!editing)
                pickOnlyTemplate(
                    form.value,
                    list.filter(t => t.current),
                );
        },
        { immediate: true },
    );
    watch(
        template,
        tpl => {
            if (tpl) applyProgramTemplate(form.value, tpl);
        },
        { immediate: true },
    );

    const addStep = (): void => {
        const rate = fieldView(template.value?.fieldRules ?? [], 'ratePercent');
        form.value.steps.push({ threshold: '', rate: rate.value });
    };
    const removeStep = (index: number): void => {
        if (form.value.steps.length < 2) return;
        form.value.steps.splice(index, 1);
        error.value = null;
    };

    async function submit(): Promise<RebateProgram | null> {
        error.value = null;
        if (!currency.value) {
            error.value = { key: 'CURRENCY_UNKNOWN', issues: [], fields: [] };
            return null;
        }
        const fields = programInputIssues(form.value);
        const result = programFormToInput(form.value, currency.value);
        if (fields.length || 'error' in result) {
            const unreadable = isUnreadable(fields);
            const key = unreadable
                ? 'NUMBER_UNREADABLE'
                : 'error' in result
                  ? result.error
                  : 'INVALID';
            error.value = { key, issues: [], fields };
            return null;
        }
        saving.value = true;
        try {
            const saved = await saveProgramDraft(result.input);
            form.value.uuid = saved.uuid;
            form.value.expectedVersion = saved.version;
            autosave.commit(programFormFrom(saved), slot(saved.uuid));
            return saved;
        } catch (e) {
            const parts = rebateErrorParts(e);
            error.value = parts
                ? {
                      key: parts.code,
                      issues: parts.issues,
                      fields: programServerIssues(parts.issues, form.value),
                  }
                : { key: 'FAILED', issues: [], fields: [] };
            if (!parts) console.warn('[commercial-terms] could not save the program draft:', e);
            return null;
        } finally {
            saving.value = false;
        }
    }

    function discardRestored(): void {
        autosave.discard();
        error.value = null;
    }

    return {
        form,
        template,
        saving,
        error,
        restored: autosave.restored,
        discardRestored,
        addStep,
        removeStep,
        submit,
    };
}
