import { computed, ref, type ComputedRef, type Ref } from 'vue';
import { i18n } from '../i18n';
import { commitmentDecisionErrorMessage } from '../api/commitmentDecisionErrors';
import {
    decideCommitment,
    type CommitmentResolution,
    type CommitmentView,
} from '../api/contractCommitments';
import { useContractCommitments, type ContractCommitmentsState } from './useContractCommitments';

export interface CommitmentDecisionState {
    commitments: ContractCommitmentsState;
    commitment: ComputedRef<CommitmentView | null>;
    open: ComputedRef<boolean>;
    resolution: Ref<CommitmentResolution | ''>;
    reason: Ref<string>;
    reasonMissing: ComputedRef<boolean>;
    submitted: Ref<boolean>;
    saving: Ref<boolean>;
    failure: Ref<string>;
    submit: () => Promise<boolean>;
}

// Only an unreachable commitment without a recorded decision can be decided; the server checks it again under its lock.
export function useCommitmentDecision(
    contractId: () => string,
    commitmentId: () => string,
): CommitmentDecisionState {
    const commitments = useContractCommitments(contractId);
    const commitment = computed(
        () => commitments.items.value.find(c => c.id === commitmentId()) ?? null,
    );
    const open = computed(() => {
        const fact = commitment.value?.fulfilment;
        return Boolean(fact?.unreachable && !fact.decisionResolution);
    });
    const resolution = ref<CommitmentResolution | ''>('');
    const reason = ref('');
    const submitted = ref(false);
    const saving = ref(false);
    const failure = ref('');
    const reasonMissing = computed(() => resolution.value === 'kept' && !reason.value.trim());

    async function submit(): Promise<boolean> {
        submitted.value = true;
        failure.value = '';
        if (!resolution.value || reasonMissing.value || !commitment.value) return false;
        saving.value = true;
        try {
            await decideCommitment(
                commitment.value.id,
                resolution.value,
                reason.value.trim() || null,
            );
            await commitments.reload();
            return true;
        } catch (e) {
            failure.value = commitmentDecisionErrorMessage(e, key => i18n.global.t(key));
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        commitments,
        commitment,
        open,
        resolution,
        reason,
        reasonMissing,
        submitted,
        saving,
        failure,
        submit,
    };
}
