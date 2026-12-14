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
import {
    previewLimitChange,
    requestLimitChange,
    type LimitChangePreviewView,
    type LimitChangeRequestView,
} from '../api/contractLimitChange';
import type { MainContractState } from '../api/contractLimitUpperLevels';
import {
    MAX_JUSTIFICATION,
    buildLimitInput,
    justificationProblem,
    rowFor,
    rowProblems,
    type LimitRow,
} from '../api/contractLimitRules';
import type { ContractView } from '../api/contracts';
import { i18n } from '../i18n';

export const PREVIEW_DELAY_MS = 400;

export interface LimitChangeFormState {
    rows: Ref<LimitRow[]>;
    justification: Ref<string>;
    addable: ComputedRef<ContractView[]>;
    preview: Ref<LimitChangePreviewView | null>;
    previewing: Ref<boolean>;
    previewFailed: Ref<boolean>;
    problems: ComputedRef<Record<string, string[]>>;
    changed: ComputedRef<boolean>;
    canSend: ComputedRef<boolean>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    addRow: (contractId: string) => void;
    removeRow: (contractId: string) => void;
    mainState: (contractId: string) => MainContractState;
    raiseMain: (contractId: string, days: number) => void;
    submit: () => Promise<LimitChangeRequestView | null>;
}

// The first row is the contract of the card; others of the same client join the one request.
export function useLimitChangeForm(
    contract: ContractView,
    siblings: ContractView[],
): LimitChangeFormState {
    const rows = ref<LimitRow[]>([rowFor(contract)]);
    const justification = ref('');
    const preview = ref<LimitChangePreviewView | null>(null);
    const previewedKey = ref('');
    const previewing = ref(false);
    const previewFailed = ref(false);
    const saving = ref(false);
    const failure = ref('');

    const addable = computed(() =>
        siblings.filter(
            s =>
                s.id !== contract.id &&
                s.erpId &&
                s.isActive &&
                s.currency === contract.currency &&
                !rows.value.some(r => r.contractId === s.id),
        ),
    );
    const problems = computed(() =>
        Object.fromEntries(rows.value.map(r => [r.contractId, rowProblems(r) as string[]])),
    );
    const previewInput = computed(() => buildLimitInput(contract.counterpartyId, rows.value, null));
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
            const result = await previewLimitChange(input);
            if (mine !== seq) return;
            preview.value = result;
            previewedKey.value = asked;
        } catch (e) {
            if (mine !== seq) return;
            console.warn('[contract] limit change preview failed:', e);
            preview.value = null;
            previewFailed.value = true;
        } finally {
            if (mine === seq) previewing.value = false;
        }
    }
    watch(key, () => {
        clearTimeout(timer);
        failure.value = '';
        previewing.value = previewInput.value !== null;
        timer = setTimeout(() => void runPreview(), PREVIEW_DELAY_MS);
    });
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

    async function submit(): Promise<LimitChangeRequestView | null> {
        const input = buildLimitInput(
            contract.counterpartyId,
            rows.value,
            justification.value.trim(),
        );
        if (!input || !canSend.value) return null;
        saving.value = true;
        failure.value = '';
        try {
            return await requestLimitChange(input);
        } catch (e) {
            failure.value =
                e instanceof AdminApiError
                    ? e.message
                    : i18n.global.t('contracts.limit.sendFailed');
            return null;
        } finally {
            saving.value = false;
        }
    }

    function addRow(contractId: string): void {
        const found = siblings.find(s => s.id === contractId);
        if (found) rows.value = [...rows.value, rowFor(found)];
    }
    function removeRow(contractId: string): void {
        if (contractId !== contract.id) {
            rows.value = rows.value.filter(r => r.contractId !== contractId);
        }
    }

    function mainState(contractId: string): MainContractState {
        if (rows.value.some(r => r.contractId === contractId)) return 'added';
        return addable.value.some(c => c.id === contractId) ? 'addable' : 'unavailable';
    }
    function raiseMain(contractId: string, days: number): void {
        if (mainState(contractId) === 'addable') addRow(contractId);
        rows.value = rows.value.map(r =>
            r.contractId === contractId ? { ...r, days: String(days) } : r,
        );
    }

    return {
        rows,
        justification,
        addable,
        preview,
        previewing,
        previewFailed,
        problems,
        changed,
        canSend,
        saving,
        failure,
        addRow,
        removeRow,
        mainState,
        raiseMain,
        submit,
    };
}
