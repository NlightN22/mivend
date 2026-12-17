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
import { linesHaveProblems, type ContractLineDraft } from '../api/partnerCreditLines';
import { i18n } from '../i18n';

const REFUSALS = [
    'CREDIT_LINE_DUPLICATE_CONTRACT',
    'CREDIT_LINE_CONTRACT_NOT_FOUND',
    'CREDIT_LINE_OTHER_PARTNER',
    'CREDIT_LINE_CONTRACT_NOT_CREDIT',
    'CREDIT_LINE_NO_ERP_ID',
    'CREDIT_LINE_CURRENCY_MIXED',
    'CREDIT_LINE_TOO_MANY',
    'CREDIT_LINE_INVALID_FIGURE',
    'CREDIT_REQUEST_ALREADY_OPEN',
];

export const PREVIEW_DELAY_MS = 400;

export interface PartnerCreditChangeFormState {
    form: Ref<PartnerCreditForm>;
    lines: Ref<ContractLineDraft[]>;
    addLine: (line: ContractLineDraft) => void;
    removeLine: (contractId: string) => void;
    justification: Ref<string>;
    preview: Ref<PartnerCreditPreviewView | null>;
    previewing: Ref<boolean>;
    previewFailed: Ref<boolean>;
    problems: ComputedRef<FormProblem[]>;
    linesInvalid: ComputedRef<boolean>;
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
    const lines = ref<ContractLineDraft[]>([]);
    const justification = ref('');
    const preview = ref<PartnerCreditPreviewView | null>(null);
    const previewedKey = ref('');
    const previewing = ref(false);
    const previewFailed = ref(false);
    const saving = ref(false);
    const failure = ref('');

    const problems = computed(() => formProblems(form.value));
    const linesInvalid = computed(() => linesHaveProblems(lines.value));
    const previewInput = computed(() =>
        buildPartnerCreditInput(partnerId, form.value, current, null, lines.value),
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
    function addLine(line: ContractLineDraft): void {
        if (!lines.value.some(l => l.contractId === line.contractId)) lines.value.push(line);
    }
    function removeLine(contractId: string): void {
        lines.value = lines.value.filter(l => l.contractId !== contractId);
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
            lines.value,
        );
        if (!input || !canSend.value) return null;
        saving.value = true;
        failure.value = '';
        try {
            return await requestPartnerCreditChange(input);
        } catch (e) {
            failure.value =
                e instanceof AdminApiError && e.code && REFUSALS.includes(e.code)
                    ? i18n.global.t(`partners.credit.change.refusal.${e.code}`)
                    : e instanceof AdminApiError
                      ? e.message
                      : i18n.global.t('partners.credit.change.sendFailed');
            return null;
        } finally {
            saving.value = false;
        }
    }

    return {
        form,
        lines,
        addLine,
        removeLine,
        linesInvalid,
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
