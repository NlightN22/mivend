import type { RequestContext } from '@vendure/core';

import { CompanyDirectoryService } from './company-directory.service';
import { companyDraftsOf, type CompanyLineInput } from './company-plan-lines';
import { COMPANY_MODEL_KIND } from './company-plan-rules';
import { assertCountPlanHasTerritory } from './count-kpi';
import { assertDistributionPlanInput } from './distribution-plan-lines';
import type { LineDraft } from './line-tree';
import type { PlanSnapshot } from './types';

// The top lines a new plan is created with (company or distribution kind) after checking them against the model kind.
export async function newPlanTopLines(
    companies: CompanyDirectoryService,
    ctx: RequestContext,
    input: {
        kindCode: string | undefined;
        territoryId: number | null;
        parentPlanId: number | null;
        period: { from: string; to: string };
        frozen: Pick<PlanSnapshot, 'kpis' | 'sets'>;
        companyLines: readonly CompanyLineInput[];
        distributionLines: readonly LineDraft[] | undefined;
    },
): Promise<LineDraft[]> {
    const { kindCode, territoryId, period, frozen } = input;
    const company = await companyDraftsOf(companies, ctx, {
        companyPlan: kindCode === COMPANY_MODEL_KIND,
        territoryId,
        period,
        lines: input.companyLines,
        frozen,
    });
    assertDistributionPlanInput({ ...input, drafts: input.distributionLines });
    if (!input.distributionLines && kindCode !== COMPANY_MODEL_KIND) {
        assertCountPlanHasTerritory(frozen.kpis, territoryId);
    }
    return [...company, ...(input.distributionLines ?? [])];
}
