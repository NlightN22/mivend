import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { useRebateGoal } from '../../composables/useRebateGoal';
import type { CommitmentOption } from '../../utils/rebateCommitmentView';
import { draftFromAgreement, draftToInput, emptyDraft } from '../../utils/rebateDraft';

const option = (over: Partial<CommitmentOption> = {}): CommitmentOption => ({
    id: '33',
    partnerId: '7',
    uuid: 'c1',
    number: '512',
    scope: 'brand',
    kind: 'volume',
    scopeName: 'brand-a',
    target: '5000',
    currency: 'RUB',
    from: '2027-01-01',
    to: '2027-03-31',
    ...over,
});

describe('useRebateGoal', () => {
    it('choosing a partner commitment fills and locks the period', () => {
        const form = ref(emptyDraft());
        const goal = useRebateGoal(form, ref([option()]));
        goal.setMode('commitment');
        goal.choose('c1');
        expect(form.value.goalPartnerCommitmentUuid).toBe('c1');
        expect([form.value.periodFrom, form.value.periodTo]).toEqual(['2027-01-01', '2027-03-31']);
        expect(goal.periodLocked.value).toBe(true);
    });

    it('never keeps both goals: switching the mode empties the other one', () => {
        const form = ref({ ...emptyDraft(), goalAmount: '100', goalPartnerCommitmentUuid: 'c1' });
        const goal = useRebateGoal(form, ref([option()]));
        goal.setMode('amount');
        expect(form.value.goalPartnerCommitmentUuid).toBe('');
        goal.setMode('commitment');
        expect(form.value.goalAmount).toBe('');
        goal.setMode('none');
        expect(form.value.goalPartnerCommitmentUuid).toBe('');
    });

    it('starts in the mode of an edited draft', () => {
        const withCommitment = ref({ ...emptyDraft(), goalPartnerCommitmentUuid: 'c1' });
        expect(useRebateGoal(withCommitment, ref([])).mode.value).toBe('commitment');
        const withAmount = ref({ ...emptyDraft(), goalAmount: '5' });
        expect(useRebateGoal(withAmount, ref([])).mode.value).toBe('amount');
    });
});

describe('the draft input', () => {
    it('sends the commitment uuid, or null when none is chosen', () => {
        const base = {
            ...emptyDraft(),
            steps: [{ threshold: '0', rate: '5' }],
        };
        expect(
            draftToInput({ ...base, goalPartnerCommitmentUuid: 'c1' }, 'p1', 'RUB')
                ?.goalPartnerCommitmentUuid,
        ).toBe('c1');
        expect(draftToInput(base, 'p1', 'RUB')?.goalPartnerCommitmentUuid).toBeNull();
    });

    it('reads the commitment back from a saved agreement', () => {
        const form = draftFromAgreement({
            uuid: 'a1',
            version: 1,
            templateUuid: 't',
            periodFrom: '2027-01-01',
            periodTo: '2027-03-31',
            settlementInterval: 'quarter',
            metric: 'turnover',
            scale: [{ threshold: 0, ratePercent: 5 }],
            limitAmount: null,
            goalAmount: null,
            goalPartnerCommitmentUuid: 'c1',
        } as never);
        expect(form.goalPartnerCommitmentUuid).toBe('c1');
    });
});
