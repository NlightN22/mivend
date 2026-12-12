import type { PartnerCreditFigures } from './partners';

// One rule for the "limit not set" badge: only when both figures are empty; a single figure is shown alone.
export function hasNoCreditFigures(
    figures: Pick<PartnerCreditFigures, 'amount' | 'termDays'>,
): boolean {
    return figures.amount === null && figures.termDays === null;
}
