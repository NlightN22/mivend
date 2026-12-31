import { adminApi } from './client';
import {
    SalesPlanCompanyAssignmentsDocument,
    SetSalesPlanCompanyAssignmentsDocument,
    type SalesPlanCompanyAssignmentsQuery,
} from './generated/graphql';

export type CompanyAssignment =
    SalesPlanCompanyAssignmentsQuery['salesPlanCompanyAssignments'][number];
export interface CompanyAssignmentInput {
    territoryId: string;
    metric: string;
    amount: number;
}

// The caller sees the own territory only; the company-wide scope sees all, and a draft with its version id.
export async function fetchCompanyAssignments(
    month: string,
    versionId: string | null = null,
): Promise<CompanyAssignment[]> {
    const data = await adminApi(SalesPlanCompanyAssignmentsDocument, { month, versionId });
    return data.salesPlanCompanyAssignments;
}

export async function saveCompanyAssignments(
    versionId: string,
    items: CompanyAssignmentInput[],
): Promise<CompanyAssignment[]> {
    const data = await adminApi(SetSalesPlanCompanyAssignmentsDocument, { versionId, items });
    return data.setSalesPlanCompanyAssignments;
}
