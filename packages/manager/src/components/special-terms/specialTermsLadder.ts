import {
    emptyLadder,
    ladderErrors,
    ladderToValue,
    type LadderForm,
    type LadderValue,
} from '../../utils/ladderForm';
import type { SpecialTermsFormState } from './specialTermsForm';

export const blankLadderFields = (): Pick<SpecialTermsFormState, 'steps' | 'ladder'> => ({
    steps: false,
    ladder: emptyLadder(),
});

// Steps replace the flat percent of an additional discount only.
export const usesSteps = (form: Pick<SpecialTermsFormState, 'steps' | 'benefitType'>): boolean =>
    form.steps && form.benefitType === 'additional-discount';

export function stepsError(
    form: SpecialTermsFormState,
    mode: 'draft' | 'submit',
    range: { min: number | null; max: number | null } = { min: null, max: null },
): 'ladderInvalid' | null {
    if (!usesSteps(form)) return null;
    // A draft keeps unfinished steps; only what is filled wrongly is refused.
    const filled = form.ladder.steps.filter(s => s.threshold.trim() || s.rate.trim());
    const checked = mode === 'submit' ? form.ladder : { ...form.ladder, steps: filled };
    const errors = ladderErrors(checked, range);
    const wrong = Object.values(errors).some(code => mode === 'submit' || code !== 'required');
    return wrong ? 'ladderInvalid' : null;
}

// The highest step a cap or a summary reads; null while no step has a percent.
export function topStepPercent(ladder: LadderForm): number | null {
    const percents = ladder.steps.map(s => (/^\d+$/.test(s.rate.trim()) ? Number(s.rate) : 0));
    const top = Math.max(0, ...percents);
    return top > 0 ? top : null;
}

// A draft sends the steps that are complete (the form refused wrong ones); the whole scale goes with the terms.
export function ladderInput(
    form: SpecialTermsFormState,
    mode: 'draft' | 'submit',
): LadderValue | null {
    if (!usesSteps(form)) return null;
    const steps =
        mode === 'submit'
            ? form.ladder.steps
            : form.ladder.steps.filter(s => s.threshold.trim() && s.rate.trim());
    const value = ladderToValue({ ...form.ladder, steps });
    return value && value.steps.length > 0 ? value : null;
}
