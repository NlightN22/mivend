import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { adminApi } from './client';
import {
    CancelSalesPlanDraftDocument,
    DismissSalesPlanRangeChangeDocument,
    ProposeSalesPlanLinesDocument,
    RefreshSalesPlanCompositionDocument,
    ReviseSalesPlanDocument,
    SalesPlanCardDocument,
    SalesPlanFactDocument,
    SalesPlanRangeChangesDocument,
    SalesPlanRangeSuggestionsDocument,
    SalesPlanLinesDocument,
    SalesPlanVersionDiffDocument,
    SubmitSalesPlanPartDocument,
    SubmitSalesPlanVersionDocument,
    SalesPlanPartsDocument,
    type SalesPlanPartsQuery,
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

export interface SalesPlanCard {
    plan: NonNullable<SalesPlanCardQuery['salesPlan']>;
    versions: SalesPlanVersion[];
}

export async function fetchSalesPlanCard(id: string): Promise<SalesPlanCard | null> {
    const data = await adminApi(SalesPlanCardDocument, { id });
    if (!data.salesPlan) return null;
    return {
        plan: data.salesPlan,
        versions: data.salesPlanVersions,
    };
}

// One level at a time: no parent lists the roots of the caller's view, a parent lists its direct children.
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
        take: SALES_PLAN_LINES_PAGE,
    });
    return data.salesPlanLines;
}

export interface FactCoverage {
    linesTotal: number;
    linesWithCost: number;
    linesEstimated: number;
}

export interface SalesPlanFactMonth {
    month: string;
    fact: number | null;
    base: number | null;
    unavailableReason: string | null;
}

export interface SalesPlanFactRow {
    lineId: string;
    metric: string;
    plan: number;
    fact: number | null;
    gap: number | null;
    // Why the fact is null, as the server words it; shown through utils/salesPlanFactReason.
    unavailableReason: string | null;
    // The figure is revenue of sale lines without VAT, services not counted.
    linesWithoutVat: boolean;
    // Gross profit only: sale lines of the figure and how many have a cost.
    coverage: FactCoverage | null;
    // Count KPIs: the month fact is of, the customers of the node that day and the figure of every started month.
    factMonth: string | null;
    factBase: number | null;
    months: SalesPlanFactMonth[] | null;
    // ISO date a product range took customers from the territory and no revision covers yet.
    rangeChangedOn: string | null;
    computedAt: string;
}

// Sales-basis analytics calls run one by one; an outer proxy may still cut sooner (docs/analytics.md).
export const FACT_REQUEST = { single: { timeoutMs: 120_000 } };

export async function fetchSalesPlanFact(versionId: string): Promise<SalesPlanFactRow[]> {
    const data = await adminApi(SalesPlanFactDocument, { versionId }, FACT_REQUEST);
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

export type SalesPlanPart = SalesPlanPartsQuery['salesPlanParts'][number];

export async function fetchSalesPlanParts(versionId: string): Promise<SalesPlanPart[]> {
    return (await adminApi(SalesPlanPartsDocument, { versionId })).salesPlanParts;
}

export async function submitSalesPlanPart(
    anchorLineId: string,
    acknowledgedRangeChanges: string[] = [],
): Promise<void> {
    await adminApi(SubmitSalesPlanPartDocument, { anchorLineId, acknowledgedRangeChanges });
}

export async function submitSalesPlanVersion(
    versionId: string,
    acknowledgedRangeChanges: string[] = [],
): Promise<SalesPlanVersion> {
    return (await adminApi(SubmitSalesPlanVersionDocument, { versionId, acknowledgedRangeChanges }))
        .submitSalesPlanVersion;
}

export async function refreshSalesPlanComposition(
    versionId: string,
    confirmDrop: string | null = null,
): Promise<void> {
    await adminApi(RefreshSalesPlanCompositionDocument, { versionId, confirmDrop });
}

export interface SalesPlanRangeChange {
    id: string;
    productTerritoryId: string;
    productTerritoryName: string;
    effectiveFrom: string;
    customers: number;
    products: number;
    canDismiss: boolean;
}

export interface SalesPlanRangeSuggestion {
    lineId: string;
    subjectId: string;
    subjectName: string | null;
    metric: string;
    previousAmount: number;
    suggestedAmount: number;
}

export async function fetchSalesPlanRangeChanges(planId: string): Promise<SalesPlanRangeChange[]> {
    return (await adminApi(SalesPlanRangeChangesDocument, { planId })).salesPlanRangeChanges;
}

export async function dismissSalesPlanRangeChange(
    planId: string,
    changeUuid: string,
    comment: string,
): Promise<void> {
    await adminApi(DismissSalesPlanRangeChangeDocument, { planId, changeUuid, comment });
}

// Never an error for the form: a failed read is just no suggestion.
export async function fetchSalesPlanRangeSuggestions(
    versionId: string,
): Promise<SalesPlanRangeSuggestion[]> {
    return (await adminApi(SalesPlanRangeSuggestionsDocument, { versionId }))
        .salesPlanRangeSuggestions;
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
};
