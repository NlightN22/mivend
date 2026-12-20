import { toMinor } from './rebateDraft';

export interface JoinGoalForm {
    amount: string;
    commitmentUuid: string;
}

export interface JoinGoalInput {
    goalAmount?: number;
    goalPartnerCommitmentUuid?: string;
}

export const emptyJoinGoal = (): JoinGoalForm => ({ amount: '', commitmentUuid: '' });

// What the goal kind asks for and nothing else; a missing figure is left to the server to require.
export function joinGoalInput(goalKind: string, form: JoinGoalForm): JoinGoalInput {
    if (goalKind === 'commitment') {
        return form.commitmentUuid ? { goalPartnerCommitmentUuid: form.commitmentUuid } : {};
    }
    const amount = goalKind === 'agreed' ? toMinor(form.amount) : null;
    return amount === null ? {} : { goalAmount: amount };
}
