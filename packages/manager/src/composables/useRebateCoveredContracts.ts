import { onMounted, computed, ref, shallowRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useLatestRequest } from '@mivend/ui-kit';
import {
    COVERED_CONTRACTS_CAP,
    fetchCoveredContracts,
    fetchPartnerContractCandidates,
    setCoveredContracts,
    type ContractCandidate,
    type CoveredContract,
} from '../api/rebateDocuments';
import { rebateErrorParts } from '../api/rebate';

// The contracts the agreement is signed against: saved rows or the default preview; a draft's list is edited here.
export function useRebateCoveredContracts(
    agreementUuid: Ref<string>,
    partnerId: Ref<string | null>,
    onSaved: () => void,
) {
    const { t, te } = useI18n();
    const covered = shallowRef<CoveredContract[]>([]);
    const failed = ref(false);
    const candidates = shallowRef<ContractCandidate[]>([]);
    const candidatesFailed = ref(false);
    const editing = ref(false);
    const selected = ref<string[]>([]);
    const saving = ref(false);
    const error = ref('');

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return { value: await fetchCoveredContracts(agreementUuid.value) };
            } catch (e) {
                console.warn('[rebate-documents] covered contracts not loaded:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            covered.value = result?.value ?? [];
        },
    );
    onMounted(() => void run());

    const isDefault = computed(
        () => covered.value.length > 0 && covered.value.every(c => c.isDefault),
    );
    const overCap = computed(() => selected.value.length > COVERED_CONTRACTS_CAP);

    async function startEdit(): Promise<void> {
        selected.value = covered.value.map(c => c.contractId);
        editing.value = true;
        error.value = '';
        candidatesFailed.value = false;
        if (!partnerId.value) return;
        try {
            candidates.value = await fetchPartnerContractCandidates(partnerId.value);
        } catch (e) {
            console.warn('[rebate-documents] contract candidates not loaded:', e);
            candidatesFailed.value = true;
        }
    }

    async function save(): Promise<void> {
        saving.value = true;
        error.value = '';
        try {
            await setCoveredContracts(agreementUuid.value, selected.value);
            editing.value = false;
            await run();
            onSaved();
        } catch (e) {
            const parts = rebateErrorParts(e);
            const key = parts ? `partners.rebate.errors.${parts.code}` : '';
            error.value = te(key)
                ? t(key, { number: parts?.issues.join(', ') ?? '' })
                : t('rebateDocuments.covered.saveFailed');
            if (!parts) console.warn('[rebate-documents] covered contracts not saved:', e);
        } finally {
            saving.value = false;
        }
    }

    return {
        covered,
        loading,
        failed,
        isDefault,
        candidates,
        candidatesFailed,
        editing,
        selected,
        saving,
        error,
        overCap,
        reload: run,
        startEdit,
        save,
        cancel: (): void => {
            editing.value = false;
        },
    };
}
