import { RequestContext, UserInputError } from '@vendure/core';

import { ALL_COMPANIES, assertSingleMonth } from './company-plan-rules';
import type { CompanyDirectoryService } from './company-directory.service';
import { validateLineTree, type LineDraft } from './line-tree';
import { COUNT_UNIT } from './count-kpi';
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
    assertNoMixedCompanies(drafts);
    validateLineTree(drafts);
    assertKnownKpis({ method: 'manual', filters: {}, baseline: null, ...input.frozen }, drafts);
    assertNoCompanyCount(input.frozen.kpis, drafts);
    await companies.assertActive(
        ctx,
        drafts.map(line => line.subjectId),
    );
    return drafts;
}

// A count of active partners is planned per channel through the heads' assignments, never as one company figure.
export function assertNoCompanyCount(
    kpis: PlanSnapshot['kpis'],
    lines: ReadonlyArray<{ kind: string; metric: string }>,
): void {
    if (lines.some(l => l.kind === 'company' && kpis[l.metric]?.unit === COUNT_UNIT)) {
        throw new UserInputError(
            'A count KPI has no company line: assign it to the heads per channel',
        );
    }
}

export function assertNoMixedCompanies(
    lines: ReadonlyArray<{ kind: string; subjectId: string; metric: string }>,
): void {
    const company = lines.filter(line => line.kind === 'company');
    const whole = new Set(company.filter(l => l.subjectId === ALL_COMPANIES).map(l => l.metric));
    if (company.some(l => l.subjectId !== ALL_COMPANIES && whole.has(l.metric))) {
        throw new UserInputError(
            'A KPI planned for all companies has no lines of single companies',
        );
    }
}

export async function assertCompaniesActive(
    companies: CompanyDirectoryService,
    ctx: RequestContext,
    lines: ReadonlyArray<{ kind: string; subjectId: string; metric: string }>,
): Promise<void> {
    assertNoMixedCompanies(lines);
    const ids = lines.filter(line => line.kind === 'company').map(line => line.subjectId);
    if (ids.length > 0) await companies.assertActive(ctx, ids);
}
