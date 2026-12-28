import { UserInputError } from '@vendure/core';

export const WEIGHT_UNIT = 'weight_kg';
export const SOLD_WEIGHT_SOURCE = 'sold-weight';

// The approval body and the plan UI carry money only; a weight part waits for the plan UI slice.
export function assertNoWeightPart(
    kpis: Readonly<Record<string, { unit: string }>> | undefined,
    lines: ReadonlyArray<{ metric: string }>,
): void {
    if (lines.some(line => kpis?.[line.metric]?.unit === WEIGHT_UNIT)) {
        throw new UserInputError('A plan with a weight KPI cannot be sent for approval yet');
    }
}
