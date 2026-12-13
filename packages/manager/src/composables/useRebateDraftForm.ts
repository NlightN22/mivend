import { computed, ref, watch, type Ref } from 'vue';
import {
    rebateErrorParts,
    saveRebateDraft,
    type RebateAgreement,
    type RebateTemplate,
} from '../api/rebate';
import {
    draftFromAgreement,
    draftToInput,
    emptyDraft,
    type RebateDraftForm,
} from '../utils/rebateDraft';

export function useRebateDraftForm(
    partnerUuid: string,
    currency: Ref<string | null>,
    templates: Ref<RebateTemplate[]>,
    editing: RebateAgreement | null,
) {
    const form = ref<RebateDraftForm>(emptyDraft());
    const saving = ref(false);
    const error = ref<{ key: string; issues: string[] } | null>(null);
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
        if (form.value.steps.length > 1) form.value.steps.splice(index, 1);
    }

    async function submit(): Promise<RebateAgreement | null> {
        error.value = null;
        if (!currency.value) {
            error.value = { key: 'CURRENCY_UNKNOWN', issues: [] };
            return null;
        }
        const input = draftToInput(form.value, partnerUuid, currency.value);
        if (!input) {
            error.value = { key: 'NUMBER_UNREADABLE', issues: [] };
            return null;
        }
        saving.value = true;
        try {
            return await saveRebateDraft(input);
        } catch (e) {
            const parts = rebateErrorParts(e);
            error.value = parts
                ? { key: parts.code, issues: parts.issues }
                : { key: 'FAILED', issues: [] };
            if (!parts) console.warn('[partners] could not save the rebate draft:', e);
            return null;
        } finally {
            saving.value = false;
        }
    }

    return { form, template, saving, error, addStep, removeStep, submit };
}
