import { UserInputError } from '@vendure/core';

import {
    DISTRIBUTION_MODEL_KIND,
    assertDistributionKpis,
    assertSingleMonth,
} from './distribution-plan-rules';
import { validateLineTree, type LineDraft } from './line-tree';
import { assertKnownKpis } from './plan-kpi-lines';
import type { PlanSnapshot } from './types';

// A distribution model makes distribution plans only and distribution lines need one; the rest of a distribution plan is checked before anything is stored.
export function assertDistributionPlanInput(input: {
    kindCode: string | undefined;
    territoryId: number | null;
    parentPlanId: number | null;
    period: { from: string; to: string };
    frozen: Pick<PlanSnapshot, 'kpis' | 'sets'>;
    drafts: readonly LineDraft[] | undefined;
}): void {
    const isDistribution = input.drafts !== undefined;
    if ((input.kindCode === DISTRIBUTION_MODEL_KIND) !== isDistribution) {
        throw new UserInputError(
            isDistribution
                ? 'Distribution lines belong to a plan of a distribution model'
                : 'A distribution model makes distribution plans only',
        );
    }
    if (!input.drafts) return;
    if (input.territoryId !== null || input.parentPlanId !== null) {
        throw new UserInputError('A distribution plan has no territory plan or parent plan');
    }
    assertSingleMonth(input.period.from, input.period.to);
    assertDistributionKpis(input.frozen.kpis);
    validateLineTree(input.drafts);
    assertKnownKpis(
        { method: 'manual', filters: {}, baseline: null, ...input.frozen },
        input.drafts,
    );
}
