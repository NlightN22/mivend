import {
    computed,
    getCurrentInstance,
    onBeforeUnmount,
    ref,
    watch,
    type ComputedRef,
    type Ref,
} from 'vue';
import { AdminApiError } from '../api/client';
import { MAX_JUSTIFICATION, justificationProblem } from '../api/contractLimitRules';
import {
    previewPartnerCreditChange,
    requestPartnerCreditChange,
    type PartnerCreditPreviewView,
    type PartnerCreditRequestView,
} from '../api/partnerCreditChange';
import {
    buildPartnerCreditInput,
    formFor,
    formProblems,
    type PartnerCreditCurrent,
    type FormProblem,
    type PartnerCreditForm,
} from '../api/partnerCreditRules';
import { i18n } from '../i18n';

export const PREVIEW_DELAY_MS = 400;

export interface PartnerCreditChangeFormState {
    form: Ref<PartnerCreditForm>;
    justification: Ref<string>;
    preview: Ref<PartnerCreditPreviewView | null>;
    previewing: Ref<boolean>;
    previewFailed: Ref<boolean>;
    problems: ComputedRef<FormProblem[]>;
    changed: ComputedRef<boolean>;
    canSend: ComputedRef<boolean>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    submit: () => Promise<PartnerCreditRequestView | null>;
}

export function usePartnerCreditChangeForm(
    partnerId: string,
    current: PartnerCreditCurrent,
    prefill: Partial<PartnerCreditForm> = {},
): PartnerCreditChangeFormState {
    const form = ref<PartnerCreditForm>({ ...formFor(current), ...prefill });
    const justification = ref('');
    const preview = ref<PartnerCreditPreviewView | null>(null);
    const previewedKey = ref('');
    const previewing = ref(false);
    const previewFailed = ref(false);
    const saving = ref(false);
    const failure = ref('');

    const problems = computed(() => formProblems(form.value));
    const previewInput = computed(() =>
        buildPartnerCreditInput(partnerId, form.value, current, null),
    );
    const key = computed(() => JSON.stringify(previewInput.value));
    const changed = computed(() => previewInput.value !== null);

    let timer: ReturnType<typeof setTimeout> | undefined;
    let seq = 0;
    async function runPreview(): Promise<void> {
        const input = previewInput.value;
        const mine = ++seq;
        if (!input) {
            preview.value = null;
            previewing.value = false;
            return;
        }
        previewing.value = true;
        previewFailed.value = false;
        const asked = key.value;
        try {
            const result = await previewPartnerCreditChange(input);
            if (mine !== seq) return;
            preview.value = result;
            previewedKey.value = asked;
        } catch (e) {
            if (mine !== seq) return;
            console.warn('[partners] credit change preview failed:', e);
            preview.value = null;
            previewFailed.value = true;
        } finally {
            if (mine === seq) previewing.value = false;
        }
    }
    function schedulePreview(): void {
        clearTimeout(timer);
        failure.value = '';
        previewing.value = previewInput.value !== null;
        timer = setTimeout(() => void runPreview(), PREVIEW_DELAY_MS);
    }
    watch(key, schedulePreview);
    if (previewInput.value !== null) schedulePreview();
    if (getCurrentInstance()) onBeforeUnmount(() => clearTimeout(timer));

    const justified = computed(
        () =>
            justificationProblem(justification.value) === null &&
            justification.value.trim().length <= MAX_JUSTIFICATION,
    );
    const canSend = computed(
        () =>
            changed.value &&
            justified.value &&
            !previewing.value &&
            !saving.value &&
            preview.value !== null &&
            previewedKey.value === key.value &&
            preview.value.valid,
    );

    async function submit(): Promise<PartnerCreditRequestView | null> {
        const input = buildPartnerCreditInput(
            partnerId,
            form.value,
            current,
            justification.value.trim(),
        );
        if (!input || !canSend.value) return null;
        saving.value = true;
        failure.value = '';
        try {
            return await requestPartnerCreditChange(input);
        } catch (e) {
            failure.value =
                e instanceof AdminApiError
                    ? e.message
                    : i18n.global.t('partners.credit.change.sendFailed');
            return null;
        } finally {
            saving.value = false;
        }
    }

    return {
        form,
        justification,
        preview,
        previewing,
        previewFailed,
        problems,
        changed,
        canSend,
        saving,
        failure,
        submit,
    };
}
