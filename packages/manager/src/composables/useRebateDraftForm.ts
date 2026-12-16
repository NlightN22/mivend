import { computed, ref, watch, type Ref } from 'vue';
import {
    rebateErrorParts,
    saveRebateDraft,
    transitionRebate,
    type RebateAgreement,
    type RebateTemplate,
} from '../api/rebate';
import {
    applyTemplate,
    draftFromAgreement,
    draftToInput,
    emptyDraft,
    pickOnlyTemplate,
    type RebateDraftForm,
} from '../utils/rebateDraft';
import {
    agreementInputIssues,
    agreementServerIssues,
    isUnreadable,
} from '../utils/rebateFormIssues';
import { fieldView } from '../utils/templateTerms';
import { emptyAssortment } from '../utils/rebateAssortment';
import { emptyGrowth } from '../utils/rebateGrowth';
import { useFormAutosave } from './useFormAutosave';
import type { FormError } from './useFormIssueView';

export function useRebateDraftForm(
    partnerUuid: Ref<string>,
    currency: Ref<string | null>,
    templates: Ref<RebateTemplate[]>,
    editing: RebateAgreement | null,
    userId: () => string | null = () => null,
) {
    const form = ref<RebateDraftForm>(editing ? draftFromAgreement(editing) : emptyDraft());
    const slot = (uuid: string): string => `rebate-agreement:${uuid}`;
    const settle = (target: RebateDraftForm): void => {
        // A form kept by the browser from before the field existed.
        target.assortment ??= emptyAssortment();
        target.growth ??= emptyGrowth();
        if (!editing)
            pickOnlyTemplate(
                target,
                templates.value.filter(t => t.current),
            );
        const tpl = templates.value.find(t => t.uuid === target.templateUuid);
        if (tpl) applyTemplate(target, tpl);
    };
    const autosave = useFormAutosave({
        form,
        userId,
        slot: slot(editing?.uuid ?? `new:${partnerUuid.value}`),
        settle,
    });
    const saving = ref(false);
    const error = ref<FormError | null>(null);
    const template = computed(
        () => templates.value.find(t => t.uuid === form.value.templateUuid) ?? null,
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
            if (tpl) applyTemplate(form.value, tpl);
        },
        { immediate: true },
    );

    function addStep(): void {
        const rate = fieldView(template.value?.fieldRules ?? [], 'ratePercent');
        form.value.steps.push({ threshold: '', rate: rate.value });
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
            autosave.commit(draftFromAgreement(saved), slot(saved.uuid));
            return saved;
        } catch (e) {
            fail(e);
            return null;
        } finally {
            saving.value = false;
        }
    }

    // The draft is saved first; when filing fails the saved draft stays and the next save updates it.
    async function saveAndSend(
        beforeFiling: (uuid: string) => Promise<boolean> = async () => true,
    ): Promise<RebateAgreement | null> {
        const saved = await submit();
        if (!saved || !(await beforeFiling(saved.uuid))) return null;
        try {
            await transitionRebate(saved.uuid, 'submit');
            return saved;
        } catch (e) {
            fail(e);
            // A new draft is opened so that the recipient can be named on its page.
            const needsRecipient = rebateErrorParts(e)?.code === 'RECIPIENT_REQUIRED';
            return needsRecipient && !editing ? saved : null;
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
        saveAndSend,
    };
}
