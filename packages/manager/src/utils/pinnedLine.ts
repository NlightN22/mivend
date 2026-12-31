import type { SalesPlanLine } from '../api/salesPlans';

export const PINNED_ERROR_CODE = 'PLAN_AMOUNT_PINNED';

// The head line and the top (department) line of a territory plan carry the amount assigned from above.
export const isPinnedLine = (line: Pick<SalesPlanLine, 'kind' | 'parentLineId'>): boolean =>
    line.kind === 'head' || (line.kind === 'department' && line.parentLineId === null);
