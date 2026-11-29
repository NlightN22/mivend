import { adminApi } from './client';
import {
    ReplaceSalesPlanLinesUnderDocument,
    SalesPlanSubjectOptionsDocument,
    SalesPlanSubtreeDocument,
    type SalesPlanLineInput,
} from './generated/graphql';
import { SALES_PLAN_LINES_PAGE, type SalesPlanLine } from './salesPlans';

export interface SubjectOption {
    subjectId: string;
    name: string;
}

// The editor resends the whole subtree, so a subtree that does not fit in these pages is refused, not cut.
const MAX_SUBTREE_PAGES = 50;

export async function fetchSalesPlanSubtree(
    versionId: string,
    metric: string,
    parentLineId: string,
): Promise<SalesPlanLine[]> {
    const lines: SalesPlanLine[] = [];
    for (let page = 0; page < MAX_SUBTREE_PAGES; page += 1) {
        const data = await adminApi(SalesPlanSubtreeDocument, {
            versionId,
            metric,
            parentLineId,
            skip: page * SALES_PLAN_LINES_PAGE,
            take: SALES_PLAN_LINES_PAGE,
        });
        lines.push(...data.salesPlanLines);
        if (data.salesPlanLines.length < SALES_PLAN_LINES_PAGE) return lines;
    }
    throw new Error('The subtree is too large to edit in one step');
}

export async function searchSubjects(
    kind: 'customer' | 'brand',
    search: string,
): Promise<SubjectOption[]> {
    const data = await adminApi(SalesPlanSubjectOptionsDocument, { kind, search: search.trim() });
    return data.salesPlanSubjectOptions;
}

export async function replaceLinesUnder(
    versionId: string,
    parentLineId: string,
    lines: SalesPlanLineInput[],
): Promise<void> {
    await adminApi(ReplaceSalesPlanLinesUnderDocument, { versionId, parentLineId, lines });
}
