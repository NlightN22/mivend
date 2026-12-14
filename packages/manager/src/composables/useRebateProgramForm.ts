import { computed, ref, watch, type Ref } from 'vue';
import { rebateErrorParts } from '../api/rebate';
import {
    saveProgramDraft,
    type RebateProgram,
    type RebateProgramTemplate,
} from '../api/rebateProgram';
import {
    emptyProgramForm,
    programFormFrom,
    programFormToInput,
    type RebateProgramForm,
} from '../utils/rebateProgramDraft';
import { isUnreadable, programInputIssues, programServerIssues } from '../utils/rebateFormIssues';
import type { FormError } from './useFormIssueView';

export function useRebateProgramForm(
    currency: Ref<string | null>,
    templates: Ref<RebateProgramTemplate[]>,
    editing: RebateProgram | null,
) {
    const form = ref<RebateProgramForm>(editing ? programFormFrom(editing) : emptyProgramForm());
    const saving = ref(false);
    const error = ref<FormError | null>(null);
    const template = computed(
        () => templates.value.find(x => x.uuid === form.value.templateUuid) ?? null,
    );

    watch(
        templates,
        list => {
            if (editing || form.value.templateUuid || list.length !== 1) return;
            form.value.templateUuid = list[0].uuid;
        },
        { immediate: true },
    );
    // A template that offers one value chooses it for the person; a value it does not allow is dropped.
    watch(
        template,
        tpl => {
            if (!tpl) return;
            const f = form.value;
            const pick = (value: string, allowed: string[]): string =>
                allowed.includes(value) ? value : allowed.length === 1 ? allowed[0] : '';
            f.metric = pick(f.metric, tpl.metrics);
            f.settlementInterval = pick(f.settlementInterval, tpl.intervals);
            f.goalKind = pick(f.goalKind, tpl.goalKinds);
            f.budgetPolicy = pick(f.budgetPolicy, tpl.budgetPolicies);
        },
        { immediate: true },
    );

    const addStep = (): void => {
        form.value.steps.push({ threshold: '', rate: '' });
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
            return await saveProgramDraft(result.input);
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

    return { form, template, saving, error, addStep, removeStep, submit };
}
