import { capProblems, type SpecialTermsCaps } from 'shared/src/special-terms-caps';
import type { SpecialTermsErrors, SpecialTermsFormState } from './specialTermsForm';
import { topStepPercent, usesSteps } from './specialTermsLadder';

// The same rules the server enforces: the level matches the commitment link, and the caps of the level hold.
export function levelErrors(
    form: SpecialTermsFormState,
    submit: boolean,
    caps: SpecialTermsCaps | null,
): SpecialTermsErrors {
    const errors: SpecialTermsErrors = {};
    const level = form.commitmentLevel;
    if (submit && !level) errors.commitmentLevel = 'levelRequired';
    if (level === 'none' && form.contractCommitmentId) errors.commitmentLevel = 'levelNoneWithLink';
    if (submit && level === 'customer-signed' && !form.contractCommitmentId) {
        errors.commitmentLevel = 'levelSignedNeedsLink';
    }
    if (!caps) return errors;
    const capped = form.benefitType !== 'markup' && form.benefitType !== 'fixed-price';
    const found = capProblems(
        {
            commitmentLevel: level,
            percent: capped ? flatOrTopPercent(form) : null,
            validFrom: form.validFrom || null,
            validTo: form.validTo || null,
        },
        caps,
    );
    if (found.some(p => p.kind === 'percent')) errors.percent = 'percentAboveCap';
    if (found.some(p => p.kind === 'duration')) errors.validTo = 'termAboveMaximum';
    return errors;
}

const flatOrTopPercent = (form: SpecialTermsFormState): number | null =>
    usesSteps(form)
        ? topStepPercent(form.ladder)
        : form.percent.trim()
          ? Number(form.percent)
          : null;
