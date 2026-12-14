import { computed, ref, type Ref } from 'vue';
import { hasCommitmentPeriod, type CommitmentOption } from '../utils/rebateCommitmentView';
import type { RebateDraftForm } from '../utils/rebateDraft';

export type RebateGoalMode = 'none' | 'commitment' | 'amount';

// The goal is a commitment or a typed figure, never both: switching the mode empties the other one.
export function useRebateGoal(form: Ref<RebateDraftForm>, commitments: Ref<CommitmentOption[]>) {
    const modeOfForm = (): RebateGoalMode =>
        form.value.goalCommitmentUuid ? 'commitment' : form.value.goalAmount ? 'amount' : 'none';
    const mode = ref<RebateGoalMode>(modeOfForm());
    const chosen = computed(
        () => commitments.value.find(c => c.uuid === form.value.goalCommitmentUuid) ?? null,
    );
    const periodLocked = computed(() => !!chosen.value && hasCommitmentPeriod(chosen.value));

    function setMode(next: RebateGoalMode): void {
        mode.value = next;
        if (next !== 'amount') form.value.goalAmount = '';
        if (next !== 'commitment') form.value.goalCommitmentUuid = '';
    }

    function choose(uuid: string): void {
        form.value.goalCommitmentUuid = uuid;
        const option = commitments.value.find(c => c.uuid === uuid);
        if (option && hasCommitmentPeriod(option)) {
            form.value.periodFrom = option.from as string;
            form.value.periodTo = option.to as string;
        }
    }

    // After the form was replaced as a whole.
    function reset(): void {
        mode.value = modeOfForm();
    }

    return { mode, chosen, periodLocked, setMode, choose, reset };
}
