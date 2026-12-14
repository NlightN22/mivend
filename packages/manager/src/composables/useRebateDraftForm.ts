import { computed, ref, watch, type Ref } from 'vue';
import {
    rebateErrorParts,
    saveRebateDraft,
    transitionRebate,
    type RebateAgreement,
    type RebateTemplate,
} from '../api/rebate';
import {
    draftFromAgreement,
    draftToInput,
    emptyDraft,
    type RebateDraftForm,
} from '../utils/rebateDraft';
import {
    agreementInputIssues,
    agreementServerIssues,
    isUnreadable,
} from '../utils/rebateFormIssues';
import type { FormError } from './useFormIssueView';

export function useRebateDraftForm(
    partnerUuid: Ref<string>,
    currency: Ref<string | null>,
    templates: Ref<RebateTemplate[]>,
    editing: RebateAgreement | null,
) {
    const form = ref<RebateDraftForm>(emptyDraft());
    const saving = ref(false);
    const error = ref<FormError | null>(null);
    const template = computed(
        () => templates.value.find(t => t.uuid === form.value.templateUuid) ?? null,
    );

    // A single published template is the common case: it is chosen for the person, the others stay a choice.
    watch(
        templates,
        list => {
            if (editing || form.value.templateUuid || list.length === 0) return;
            if (list.length === 1) form.value.templateUuid = list[0].uuid;
        },
        { immediate: true },
    );
    if (editing) form.value = draftFromAgreement(editing);
    watch(
        template,
        tpl => {
            if (!tpl) return;
            if (!tpl.metrics.includes(form.value.metric))
                form.value.metric = tpl.metrics.length === 1 ? tpl.metrics[0] : '';
            if (!tpl.intervals.includes(form.value.settlementInterval))
                form.value.settlementInterval = '';
        },
        { immediate: true },
    );

    function addStep(): void {
        form.value.steps.push({ threshold: '', rate: '' });
    }
    function removeStep(index: number): void {
        if (form.value.steps.length < 2) return;
        form.value.steps.splice(index, 1);
        error.value = null;
    }

    function fail(e: unknown): void {
        const parts = rebateErrorParts(e);
        error.value = parts
            ? {
                  key: parts.code,
                  issues: parts.issues,
                  fields: agreementServerIssues(parts.issues, form.value),
              }
            : { key: 'FAILED', issues: [], fields: [] };
        if (!parts) console.warn('[commercial-terms] rebate draft request failed:', e);
    }

    async function submit(): Promise<RebateAgreement | null> {
        error.value = null;
        if (!currency.value) {
            error.value = { key: 'CURRENCY_UNKNOWN', issues: [], fields: [] };
            return null;
        }
        const fields = agreementInputIssues(form.value);
        const input = draftToInput(form.value, partnerUuid.value, currency.value);
        if (fields.length || !input) {
            // An empty required field also yields no input; it is a fill error, not an unreadable number.
            const unreadable = fields.length ? isUnreadable(fields) : !input;
            error.value = { key: unreadable ? 'NUMBER_UNREADABLE' : 'INVALID', issues: [], fields };
            return null;
        }
        saving.value = true;
        try {
            const saved = await saveRebateDraft(input);
            form.value.uuid = saved.uuid;
            form.value.expectedVersion = saved.version;
            return saved;
        } catch (e) {
            fail(e);
            return null;
        } finally {
            saving.value = false;
        }
    }

    // The draft is saved first; when filing fails the saved draft stays and the next save updates it.
    async function saveAndSend(): Promise<RebateAgreement | null> {
        const saved = await submit();
        if (!saved) return null;
        try {
            await transitionRebate(saved.uuid, 'submit');
            return saved;
        } catch (e) {
            fail(e);
            return null;
        }
    }

    return { form, template, saving, error, addStep, removeStep, submit, saveAndSend };
}
