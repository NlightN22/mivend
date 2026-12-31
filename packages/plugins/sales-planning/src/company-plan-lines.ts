import { RequestContext, UserInputError } from '@vendure/core';

import { ALL_COMPANIES, assertSingleMonth } from './company-plan-rules';
import type { CompanyDirectoryService } from './company-directory.service';
import { validateLineTree, type LineDraft } from './line-tree';
import { assertKnownKpis } from './plan-kpi-lines';
import type { PlanSnapshot } from './types';

// A line of a company plan: the company (ERP id of the organization), the KPI and the amount; the target is the amount.
export interface CompanyLineInput {
    companyErpId: string;
    metric: string;
    amount: number;
}

// The top lines of a new plan from its company lines, checked before anything is stored; none for a department plan.
export async function companyDraftsOf(
    companies: CompanyDirectoryService,
    ctx: RequestContext,
    input: {
        companyPlan: boolean;
        territoryId: number | null;
        period: { from: string; to: string };
        lines: readonly CompanyLineInput[];
        frozen: Pick<PlanSnapshot, 'kpis' | 'sets'>;
    },
): Promise<LineDraft[]> {
    if (!input.companyPlan) {
        if (input.lines.length > 0) {
            throw new UserInputError('Company lines belong to a company plan');
        }
        return [];
    }
    if (input.territoryId !== null) throw new UserInputError('A company plan has no territory');
    assertSingleMonth(input.period.from, input.period.to);
    const drafts = input.lines.map(
        (line, index): LineDraft => ({
            key: `company:${index}`,
            parentKey: null,
            kind: 'company',
            subjectId: line.companyErpId,
            metric: line.metric,
            targetAmount: line.amount,
            proposalAmount: null,
            amount: line.amount,
        }),
    );
    if (drafts.length === 0) return drafts;
    const whole = new Set(drafts.filter(d => d.subjectId === ALL_COMPANIES).map(d => d.metric));
    if (drafts.some(d => d.subjectId !== ALL_COMPANIES && whole.has(d.metric))) {
        throw new UserInputError(
            'A KPI planned for all companies has no lines of single companies',
        );
    }
    validateLineTree(drafts);
    assertKnownKpis({ method: 'manual', filters: {}, baseline: null, ...input.frozen }, drafts);
    await companies.assertActive(
        ctx,
        drafts.map(line => line.subjectId),
    );
    return drafts;
}

export async function assertCompaniesActive(
    companies: CompanyDirectoryService,
    ctx: RequestContext,
    lines: ReadonlyArray<{ kind: string; subjectId: string }>,
): Promise<void> {
    const ids = lines.filter(line => line.kind === 'company').map(line => line.subjectId);
    if (ids.length > 0) await companies.assertActive(ctx, ids);
}
