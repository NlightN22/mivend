import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { adminApi } from './client';
import {
    CancelSalesPlanDraftDocument,
    ProposeSalesPlanLinesDocument,
    ReviseSalesPlanDocument,
    SalesPlanCardDocument,
    SalesPlanFactDocument,
    SalesPlanLinesDocument,
    SalesPlanVersionDiffDocument,
    SubmitSalesPlanVersionDocument,
    UpdateSalesPlanLinesDocument,
    type SalesPlanCardQuery,
    type SalesPlanLineChangeInput,
    type SalesPlanLineFieldsFragment,
    type SalesPlanListFieldsFragment,
    type SalesPlanVersionFieldsFragment,
} from './generated/graphql';

export type SalesPlanListItem = SalesPlanListFieldsFragment;
export type SalesPlanVersion = SalesPlanVersionFieldsFragment;
export type SalesPlanLine = SalesPlanLineFieldsFragment;

export const SALES_PLAN_STATUSES = [
    'draft',
    'submitted',
    'approved',
    'returned',
    'rejected',
    'cancelled',
    'superseded',
] as const;
export type SalesPlanStatus = (typeof SALES_PLAN_STATUSES)[number];

export const SALES_PLAN_STATUS_VARIANT: Record<SalesPlanStatus, StatusBadgeVariant> = {
    draft: 'neutral',
    submitted: 'info',
    approved: 'success',
    returned: 'warning',
    rejected: 'danger',
    cancelled: 'neutral',
    superseded: 'neutral',
};

export const SALES_PLAN_LINES_PAGE = 100;
const SALES_PLAN_ROOT_SCAN = 5000;

export interface SalesPlanMetric {
    code: string;
    name: string;
    additive: boolean;
    factAvailable: boolean;
}

export interface SalesPlanCard {
    plan: NonNullable<SalesPlanCardQuery['salesPlan']>;
    versions: SalesPlanVersion[];
    metrics: SalesPlanMetric[];
}

export async function fetchSalesPlanCard(id: string): Promise<SalesPlanCard | null> {
    const data = await adminApi(SalesPlanCardDocument, { id });
    if (!data.salesPlan) return null;
    return {
        plan: data.salesPlan,
        versions: data.salesPlanVersions,
        metrics: data.salesPlanMetrics,
    };
}

// Children load one page at a time. Without a parent the server lists every line in scope, so the top of
// the tree is the lines whose parent is missing from the answer (the real roots, or the first visible level).
export async function fetchSalesPlanLines(
    versionId: string,
    metric: string,
    parentLineId: string | null,
    skip: number,
): Promise<SalesPlanLine[]> {
    const data = await adminApi(SalesPlanLinesDocument, {
        versionId,
        metric,
        parentLineId,
        skip,
        take: parentLineId === null ? SALES_PLAN_ROOT_SCAN : SALES_PLAN_LINES_PAGE,
    });
    const lines = data.salesPlanLines;
    if (parentLineId !== null) return lines;
    const ids = new Set(lines.map(line => line.id));
    return lines.filter(line => line.parentLineId === null || !ids.has(line.parentLineId));
}

export interface SalesPlanFactRow {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    computedAt: string;
}

export async function fetchSalesPlanFact(versionId: string): Promise<SalesPlanFactRow[]> {
    const data = await adminApi(SalesPlanFactDocument, { versionId });
    return data.salesPlanFact.rows;
}

export interface SalesPlanDiffRow {
    lineId: string;
    kind: string;
    subjectId: string;
    metric: string;
    before: number | null;
    after: number | null;
}

export async function fetchSalesPlanDiff(from: string, to: string): Promise<SalesPlanDiffRow[]> {
    const data = await adminApi(SalesPlanVersionDiffDocument, {
        fromVersionId: from,
        toVersionId: to,
    });
    return data.salesPlanVersionDiff;
}

export async function reviseSalesPlan(
    planId: string,
    justification: string,
): Promise<SalesPlanVersion> {
    const data = await adminApi(ReviseSalesPlanDocument, {
        planId,
        justification: justification || undefined,
    });
    return data.reviseSalesPlan;
}

export async function submitSalesPlanVersion(versionId: string): Promise<SalesPlanVersion> {
    return (await adminApi(SubmitSalesPlanVersionDocument, { versionId })).submitSalesPlanVersion;
}

export async function cancelSalesPlanDraft(versionId: string): Promise<SalesPlanVersion> {
    return (await adminApi(CancelSalesPlanDraftDocument, { versionId })).cancelSalesPlanDraft;
}

export async function proposeSalesPlanLine(
    versionId: string,
    lineId: string,
    proposalAmount: number,
): Promise<void> {
    await adminApi(ProposeSalesPlanLinesDocument, {
        versionId,
        proposals: [{ lineId, proposalAmount }],
    });
}

export async function updateSalesPlanLines(
    versionId: string,
    changes: SalesPlanLineChangeInput[],
): Promise<void> {
    await adminApi(UpdateSalesPlanLinesDocument, { versionId, changes });
}

// Kinds are categorical hues, not statuses: the same kind has the same chip on every row.
export const SALES_PLAN_KIND_VARIANT: Record<string, StatusBadgeVariant> = {
    department: 'cat-1',
    head: 'cat-2',
    manager: 'cat-3',
    customer: 'cat-4',
    brand: 'cat-5',
};
